# 🛡️ LIGTAS (Local Integrated Geo-Tracking Alert System)

**Version:** 1.0.0  
**Target Area:** Catbalogan City, Samar, Philippines

LIGTAS is a comprehensive, location-aware emergency response platform designed to bridge the gap between citizens and the CDRRMO (City Disaster Risk Reduction and Management Office). It provides a single-page, real-time interface for reporting incidents, accessing emergency services, and managing disaster response.

---

## ✨ Key Features

### 👥 For Citizens
*   **One-Tap SOS:** Immediate access to dial 911 with haptic feedback.
*   **Incident Reporting:** Submit detailed reports (Fire, Accident, Flood, etc.) including photos and GPS coordinates.
*   **Anya (Emergency Guide):** An interactive chat guide to help users navigate emergency procedures.
*   **Geo-Fencing:** Advanced security ensures emergency reporting features are only active when the user is within 10km of Catbalogan City center.
*   **Medical Profiles:** Secure storage of Blood Type, Medical Conditions, and Emergency Contacts (ICE) for faster first-responder identification.

### 👮 For Admins
*   **Incident Command Dashboard:** Real-time statistics on pending vs. resolved cases.
*   **Live Incident Feed:** Manage and resolve incoming reports with a single click.
*   **Activity Logging:** Complete audit trail of system actions and logins.
*   **User Management:** Secure registration and multi-stage password recovery using dynamic verification codes.

---

## 🚀 Quick Start

### Prerequisites
*   A modern web browser (Chrome, Safari, or Firefox).
*   **Location Services:** The app requires GPS access to function as intended.

### Running Locally
1.  Clone this repository or extract the files.
2.  Open `index.html` in your browser.
3.  **Note:** For the PWA (Progressive Web App) features and Geolocation to work reliably in most browsers, it is recommended to serve the files through a local server:
    ```bash
    # Using Python
    python3 -m http.server 8080
    
    # Using Node.js
    npx serve .
    ```

---

##  Project Architecture

| File | Description |
| :--- | :--- |
| `index.html` | The core Single Page Application (SPA) structure. |
| `app.js` | Main application logic, state management, and event handling. |
| `style.css` | Design system including Dark/Light themes and responsive layouts. |
| `sw.js` | Service Worker for offline capabilities and PWA support. |
| `manifest.json` | Configuration for "Add to Home Screen" functionality. |

---

## 🔐 Security & Data

Currently, LIGTAS utilizes **`localStorage`** and **`sessionStorage`** to manage:
*   **Admin Accounts:** Encrypted (simulated) local database for officer credentials.
*   **Incident Reports:** Stored locally on the device (ideal for standalone command center tablets).
*   **Session State:** Maintains login status across refreshes.

### Password Recovery
The system implements a manual reset flow:
1.  Officer enters registered email.
2.  A 6-character alphanumeric verification code is generated on-screen.
3.  Once verified, the officer can set a new password, ensuring access isn't lost if credentials are forgotten.

---

## 📍 Location Constraints

The system is locked to Catbalogan City center:
*   **Latitude:** `11.7749`
*   **Longitude:** `124.8874`
*   **Service Radius:** 10 kilometers.

To modify these constraints (e.g., for a different city), update the `CATBALOGAN` and `RADIUS_KM` constants at the top of `app.js`.

---

## 🛠️ Future Roadmap (Firebase Integration)

To scale LIGTAS for a city-wide deployment, it is recommended to integrate **Firebase**:

1.  **Auth:** Replace `localStorage` checks with `firebase.auth()` in `handleAdminLogin`.
2.  **Firestore:** Replace `REPORTS_KEY` logic with a Firestore collection to allow multiple admins to see reports simultaneously.
3.  **Storage:** Use Firebase Storage for high-resolution incident photos.
4.  **Messaging:** Integrate Cloud Messaging (FCM) for real-time push notifications to all registered admins.

---

## 🎨 Customization

*   **Logo:** Replace `logo/logo.png` and `logo/logo1.png` with your official city/agency seals.
*   **Hotlines:** Update the hotline cards in `index.html` within the `services-section` to reflect current agency numbers.
*   **Theme:** Use the CSS variables in `style.css` to adjust the "Emergency Red" (`--color-primary`) to match local agency colors.

---

*LIGTAS – Making Catbalogan City safer, one tap at a time. 🛡️*
