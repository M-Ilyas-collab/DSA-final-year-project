
#include <iostream>
using namespace std;

int queue[5];
int front = -1;
int rear = -1;

// Add patient
void enqueue(int patient) {

    if ((rear + 1) % 5 == front) {
        cout << "Queue is Full\n";
        return;
    }

    if (front == -1) {
        front = 0;
    }

    rear = (rear + 1) % 5;
    queue[rear] = patient;

    cout << patient << " Added\n";
}

// Remove patient
void dequeue() {

    if (front == -1) {
        cout << "Queue is Empty\n";
        return;
    }

    cout << queue[front] << " Removed\n";

    if (front == rear) {
        front = -1;
        rear = -1;
    }
    else {
        front = (front + 1) % 5;
    }
}

// Display patients
void display() {

    if (front == -1) {
        cout << "Queue is Empty\n";
        return;
    }

    cout << "Waiting Patients: ";

    int i = front;

    while (true) {
        cout << queue[i] << " ";

        if (i == rear) {
            break;
        }

        i = (i + 1) % 5;
    }

    cout << endl;
}

int main() {

    enqueue(101);
    enqueue(102);
    enqueue(103);
    enqueue(104);
    enqueue(105);

    display();

    dequeue();
    dequeue();

    enqueue(106);
    enqueue(107);

    display();

    return 0;
}
