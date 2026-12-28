
from flask import Flask, jsonify, request
from flask_cors import CORS
import sqlite3
import os
import subprocess
from datetime import datetime, date

app = Flask(__name__)
CORS(app)

# Database file
DB_PATH = os.path.join(os.path.dirname(__file__), "careflow.db")
CPP_PATH = os.path.join(
    os.path.dirname(os.path.dirname(__file__)),
    "DSA",
    "priorityqueue.exe"
)

# Database connection
def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

# Run C++ Priority Queue
def run_cpp_priority_queue(patients):

    input_data = ""

    for patient in patients:
        patient_id = patient["id"]

        if patient["type"] == "emergency":
            level = 1
        else:
            level = 2

        input_data += f"{patient_id} {level}\n"

    try:
        result = subprocess.run(
            [CPP_PATH],
            input=input_data,
            capture_output=True,
            text=True,
            timeout=10
        )

        if result.returncode != 0:
            return {"error": result.stderr}, 500

        output = result.stdout.strip()

        if output == "QUEUE_EMPTY":
            return {"next_patient_id": None}, 200

        for line in output.splitlines():
            if line.startswith("NEXT_PATIENT_ID:"):
                patient_id = int(line.split(":")[1])
                return {"next_patient_id": patient_id}, 200

        return {"error": "C++ did not return patient ID"}, 500

    except Exception as error:
        return {"error": str(error)}, 500
# Create database and update old table if needed
def create_database():
    conn = get_db()

    conn.execute("""
        CREATE TABLE IF NOT EXISTS patients (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            token TEXT UNIQUE,
            name TEXT NOT NULL,
            age INTEGER NOT NULL,
            gender TEXT DEFAULT '',
            phone TEXT NOT NULL,
            department TEXT DEFAULT '',
            doctor TEXT NOT NULL,
            type TEXT DEFAULT 'normal',
            status TEXT DEFAULT 'waiting',
            date TEXT DEFAULT '',
            time TEXT DEFAULT '',
            queue_order INTEGER DEFAULT 0
        )
    """)

    # Add missing columns to an existing database
    existing_columns = {
        row["name"]
        for row in conn.execute("PRAGMA table_info(patients)").fetchall()
    }

    new_columns = {
        "gender": "TEXT DEFAULT ''",
        "department": "TEXT DEFAULT ''",
        "type": "TEXT DEFAULT 'normal'",
        "date": "TEXT DEFAULT ''",
        "time": "TEXT DEFAULT ''",
        "queue_order": "INTEGER DEFAULT 0"
    }

    for column, definition in new_columns.items():
        if column not in existing_columns:
            conn.execute(
                f"ALTER TABLE patients ADD COLUMN {column} {definition}"
            )

    conn.commit()
    conn.close()


# Generate patient token
def generate_token(conn, department, patient_type):
    prefix = "".join(
        word[0] for word in department.split()
    ).upper()[:2]

    if patient_type == "emergency":
        prefix = "E-" + prefix

    token_prefix = prefix + "-"

    count = conn.execute(
        "SELECT COUNT(*) FROM patients WHERE token LIKE ?",
        (token_prefix + "%",)
    ).fetchone()[0]

    return f"{token_prefix}{count + 1:03d}"


# Home page
@app.route("/")
def home():
    return jsonify({
        "message": "Welcome to CareFlow!"
    })


# Backend status
@app.route("/api/status")
def status():
    return jsonify({
        "backend": "Python Flask",
        "project": "CareFlow",
        "status": "Connected"
    })


# Register patient
@app.route("/api/patients", methods=["POST"])
def register_patient():
    data = request.get_json(silent=True) or {}

    name = str(data.get("name", "")).strip()
    phone = str(data.get("phone", "")).strip()
    doctor = str(data.get("doctor", "")).strip()
    gender = str(data.get("gender", "")).strip()
    department = str(data.get("department", "")).strip()
    patient_type = str(data.get("type", "normal")).lower().strip()

    try:
        age = int(data.get("age"))
        if age <= 0:
            raise ValueError
    except (ValueError, TypeError):
        return jsonify({"error": "Invalid age"}), 400

    if not all([name, phone, doctor, gender, department]):
        return jsonify({"error": "Please fill all fields"}), 400

    if patient_type not in ["normal", "emergency"]:
        return jsonify({"error": "Invalid patient type"}), 400

    conn = get_db()

    try:
        today = date.today().isoformat()
        current_time = datetime.now().astimezone().isoformat()

        waiting_count = conn.execute("""
            SELECT COUNT(*) FROM patients
            WHERE date = ? AND status = 'waiting'
        """, (today,)).fetchone()[0]

        cursor = conn.execute("""
            INSERT INTO patients (
                name, age, gender, phone, department,
                doctor, type, status, date, time, queue_order
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            name, age, gender, phone, department,
            doctor, patient_type, "waiting",
            today, current_time, waiting_count
        ))

        patient_id = cursor.lastrowid

        token = generate_token(conn, department, patient_type)

        conn.execute(
            "UPDATE patients SET token = ? WHERE id = ?",
            (token, patient_id)
        )

        conn.commit()

        patient = conn.execute(
            "SELECT * FROM patients WHERE id = ?",
            (patient_id,)
        ).fetchone()

        return jsonify({
            "message": "Patient registered successfully",
            "patient": dict(patient)
        }), 201

    except sqlite3.Error as error:
        conn.rollback()
        return jsonify({"error": str(error)}), 500

    finally:
        conn.close()


# Show all patients
@app.route("/api/patients", methods=["GET"])
def get_patients():
    conn = get_db()

    patients = conn.execute("""
        SELECT * FROM patients
        ORDER BY id DESC
    """).fetchall()

    conn.close()

    return jsonify([dict(patient) for patient in patients])


# C++ Priority Queue API
@app.route("/api/priority-queue", methods=["GET"])
def priority_queue_api():

    conn = get_db()

    patients = conn.execute("""
        SELECT * FROM patients
        WHERE status = 'waiting'
        ORDER BY queue_order ASC
    """).fetchall()

    conn.close()

    patient_list = [dict(patient) for patient in patients]

    result, status_code = run_cpp_priority_queue(patient_list)

    return jsonify(result), status_code

# Update patient status
@app.route("/api/patients/<int:patient_id>", methods=["PATCH"])
def update_patient(patient_id):
    data = request.get_json(silent=True) or {}
    new_status = str(data.get("status", "")).lower().strip()

    allowed_statuses = ["waiting", "serving", "completed"]

    if new_status not in allowed_statuses:
        return jsonify({"error": "Invalid patient status"}), 400

    conn = get_db()

    try:
        cursor = conn.execute("""
            UPDATE patients
            SET status = ?
            WHERE id = ?
        """, (new_status, patient_id))

        conn.commit()

        if cursor.rowcount == 0:
            return jsonify({"error": "Patient not found"}), 404

        patient = conn.execute(
            "SELECT * FROM patients WHERE id = ?",
            (patient_id,)
        ).fetchone()

        return jsonify({
            "message": "Patient status updated",
            "patient": dict(patient)
        })

    finally:
        conn.close()


# Delete all patients
@app.route("/api/patients", methods=["DELETE"])
def delete_patients():
    conn = get_db()

    try:
        conn.execute("DELETE FROM patients")
        conn.commit()

        return jsonify({
            "message": "All patient records deleted"
        })

    finally:
        conn.close()


if __name__ == "__main__":
    create_database()
    app.run(debug=True, port=5000)
