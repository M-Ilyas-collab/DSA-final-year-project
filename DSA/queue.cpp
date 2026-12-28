
#include <iostream>
using namespace std;

int main() {

    int queue[5];
    int front = 0;
    int rear = -1;

    // Add 5 patients
    for (int i = 1; i <= 5; i++) {

        if (rear == 4) {
            cout << "Queue is Full\n";
        }
        else {
            rear++;
            queue[rear] = 100 + i;
        }
    }

    // Display Queue
    cout << "\nWaiting Patients: ";

    for (int i = front; i <= rear; i++) {
        cout << queue[i] << " ";
    }

    // Try to add 6th patient
    if (rear == 4) {
        cout << "\nOverflow! Queue is Full";
    }

    // Remove all patients
    while (front <= rear) {
        cout << "\nRemoved: " << queue[front];
        front++;
    }

    // Try to remove again
    if (front > rear) {
        cout << "\nUnderflow! Queue is Empty";
    }

    return 0;
}
