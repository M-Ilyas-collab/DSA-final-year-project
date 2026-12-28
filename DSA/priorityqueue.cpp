
#include <iostream>
using namespace std;

int patients[5];
int priority[5];
int n = 0;

// Add patient
void addPatient(int id, int level) {

    if (n == 5) {
        cout << "Queue is Full\n";
        return;
    }

    patients[n] = id;
    priority[n] = level;
    n++;

    cout << "Patient Added: " << id << endl;
}

// Sort patients by priority
void sortQueue() {

    for (int i = 0; i < n; i++) {

        for (int j = i + 1; j < n; j++) {

            if (priority[j] < priority[i]) {

                swap(priority[i], priority[j]);
                swap(patients[i], patients[j]);

            }
        }
    }
}


// Remove highest priority patient
void removePatient() {
    if (n == 0) {
        cout << "Queue is Empty\n";
        return;
    }

    sortQueue();

    cout << "\nPatient Removed: " << patients[0] << endl;

    for (int i = 0; i < n - 1; i++) {
        patients[i] = patients[i + 1];
        priority[i] = priority[i + 1];
    }

    n--;
}
// Display patients
void displayQueue() {

    sortQueue();

    cout << "\nHospital Priority Queue:\n";

    for (int i = 0; i < n; i++) {

        if (priority[i] == 1) {
            cout << patients[i] << " - Emergency\n";
        }
        else {
            cout << patients[i] << " - Normal\n";
        }
    }
}

int main() {

    int id, level;

    // Receive patient data from Python
    while (cin >> id >> level) {
        addPatient(id, level);
    }

    // Sort patients
    sortQueue();

    // Return next patient ID to Python
    if (n > 0) {
        cout << "NEXT_PATIENT_ID:" << patients[0] << endl;
    }
    else {
        cout << "QUEUE_EMPTY" << endl;
    }

    return 0;
}