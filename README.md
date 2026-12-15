# MeetSpace – High-Quality Video Conferencing Solution

MeetSpace is a full-stack real-time video conferencing web application built with **React**, **Node.js**, **Express.js**, **MongoDB**, **Socket.IO**, and **WebRTC**.

---

## Features Implemented

1. **User Authentication & Profile**
   - Registration, Login, Logout, and JWT + HTTP-only cookie session persistence
   - Editable User Profile (Full Name, Role/Title, Bio, Avatar Color) and Password Update
   - Personal Conferencing Statistics (Meetings Hosted, Joined, Total Minutes)
2. **Create & Share Meetings**
   - Generate unique Meeting IDs (`xxx-xxxx-xxx`) and shareable `/join/:meetingId` links
   - Optional room agenda/description and passcode protection
3. **Join Meeting & Pre-Join Lobby**
   - Join via raw Meeting ID or full invite link
   - Live Camera & Microphone preview before entering the room
4. **WebRTC Audio & Video Conferencing**
   - Peer-to-peer WebRTC media connections with ICE/STUN negotiation over Socket.IO
   - Mute/Unmute Microphone, Camera On/Off, and live participant status badges
5. **Screen Sharing**
   - Real-time screen sharing (`getDisplayMedia`) with seamless WebRTC track replacement and spotlight layout
6. **In-Meeting Real-Time Chat**
   - Instant Socket.IO messaging with participant names, timestamps, unread message badge, and MongoDB persistence
7. **Participant Management & Host Controls**
   - Live participant drawer with role badges
   - Host moderation: Mute individual participants, Mute All, Lock/Unlock room, Remove participant, and End Meeting for Everyone
8. **Meeting Recording**
   - Browser-based composite video + mixed Web Audio recording (`MediaRecorder`) with `.webm` download and room-wide recording notification banner
9. **Meeting History**
   - Searchable and filterable history of hosted and joined meetings stored in MongoDB (date, time, duration, Meeting ID, participants, message count)

---

## Project Structure

```text
meetspace/
├── package.json              # Root helper scripts
├── README.md
├── server/                   # Node.js + Express + MongoDB + Socket.IO backend
│   ├── .env
│   ├── .env.example
│   ├── package.json
│   ├── src/
│   │   ├── app.js
│   │   ├── index.js
│   │   ├── config/db.js
│   │   ├── controllers/
│   │   ├── middleware/auth.js
│   │   ├── models/
│   │   ├── routes/
│   │   ├── socket/socketHandler.js
│   │   └── utils/generateMeetingId.js
│   └── tests/api.test.js
└── client/                   # React + Vite frontend
    ├── index.html
    ├── package.json
    ├── vite.config.js
    └── src/
        ├── App.jsx
        ├── main.jsx
        ├── components/
        ├── context/AuthContext.jsx
        ├── hooks/
        ├── pages/
        ├── services/api.js
        └── styles/
```

---

## Prerequisites

- **Node.js** v18+ and **npm**
- **MongoDB** (Local MongoDB Community Server running on `mongodb://127.0.0.1:27017/meetspace` or a MongoDB Atlas connection string in `server/.env`)

---

## Installation & Setup

### 1. Install Backend Dependencies
```bash
cd server
npm install
```

### 2. Configure Backend Environment
Review `server/.env` (created from `server/.env.example`):
```env
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/meetspace
JWT_SECRET=meetspace_dev_secret_key_2026_change_in_prod
JWT_EXPIRES_IN=7d
CLIENT_URL=http://localhost:5173
```

### 3. Install Frontend Dependencies
```bash
cd ../client
npm install
```

---

## Running the Application

Open two terminals:

**Terminal 1 – Start Backend Server:**
```bash
cd server
npm run dev
```
The backend API & Socket.IO server runs on `http://localhost:5000`.

**Terminal 2 – Start Frontend Dev Server:**
```bash
cd client
npm run dev
```
Open `http://localhost:5173` in your browser.

*(To test multi-user WebRTC video/audio/chat/host controls on one computer, open a second browser window or Incognito tab and log in as a second user.)*

---

## Running Automated Tests & Build Verification

**Backend API & Socket.IO Tests:**
```bash
cd server
npm test
```

**Frontend Production Build:**
```bash
cd client
npm run build
```
