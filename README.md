

\# Krikbuzz Live 🏏



\*\*A real-time cricket match centre built for cricket fans.\*\*



Krikbuzz Live brings live match updates, ball-by-ball commentary, fan interaction, predictions and AI-powered match insights together in one web application.



\## 🌐 Live Demo



\- \*\*Website:\*\* https://krikbuzz-live-nine-sigma.vercel.app

\- \*\*Backend API:\*\* https://krikbuzz-live-h9ce.onrender.com

\- \*\*GitHub:\*\* https://github.com/sanyaasrani/Krikbuzz-Live



> The currently deployed match is a simulated demo match. The simulator generates ball-by-ball events to demonstrate real-time functionality; it is not an official live cricket data feed.



\## ✨ Features



\### Live Match Centre

\- Live scoreboard with runs, wickets, overs and run rate.

\- Automatic demo match simulation.

\- Ball-by-ball updates.

\- Real-time updates using WebSocket technology.



\### Ask the Match AI

\- Ask questions about match performance and recent deliveries.

\- AI-generated match insights using Google Gemini.

\- Match context supplied to the AI for relevant answers.



\### Fan Chat

\- User authentication.

\- Share match-related messages with other fans.

\- Messages are checked through an AI moderation service.



\### Predictions and Leaderboard

\- Submit predictions for upcoming overs.

\- Earn points based on prediction accuracy.

\- View leaderboard rankings.



\## 🛠️ Technology Stack



| Layer | Technologies |

|---|---|

| Frontend | React, Vite, CSS |

| Backend | Node.js, Express.js |

| Database | MongoDB, Mongoose |

| Real-time communication | Socket.IO, WebSocket |

| Authentication | JWT |

| AI integration | Google Gemini API |

| Deployment | Vercel, Render |



\## 🏗️ Project Structure



```text

Krikbuzz-Live/

│

├── client/

│   ├── public/

│   └── src/

│       ├── assets/

│       ├── App.jsx

│       ├── App.css

│       ├── index.css

│       ├── main.jsx

│       └── socket.js

│

├── server/

│   ├── src/

│   │   ├── config/

│   │   ├── controllers/

│   │   ├── middlewares/

│   │   ├── models/

│   │   ├── routes/

│   │   ├── services/

│   │   └── server.js

│   ├── package.json

│   └── .gitignore

│

├── ARCHITECTURE.md

├── README.md

└── .gitignore

```



\## ⚙️ Run Locally



\### Prerequisites

\- Node.js

\- npm

\- MongoDB Atlas account or MongoDB instance

\- Google Gemini API key



\### 1. Clone the repository



```bash

git clone https://github.com/sanyaasrani/Krikbuzz-Live.git

cd Krikbuzz-Live

```



\### 2. Install backend dependencies



```bash

cd server

npm install

```



\### 3. Configure backend environment



Create `server/.env`:



```env

PORT=5000

MONGODB\_URI=your\_mongodb\_connection\_string

JWT\_SECRET=your\_jwt\_secret

GEMINI\_API\_KEY=your\_gemini\_api\_key

CLIENT\_URL=http://localhost:5173

```



Never commit real environment variables or API keys.



\### 4. Start the backend



```bash

node src/server.js

```



\### 5. Install and start the frontend



Open another terminal:



```bash

cd client

npm install

```



Create `client/.env`:



```env

VITE\_API\_URL=http://localhost:5000

```



Start Vite:



```bash

npm run dev

```



Open `http://localhost:5173` in your browser.



\## 🚀 Deployment



\- Frontend is deployed on Vercel.

\- Backend is deployed on Render.

\- MongoDB Atlas is used for database storage.

\- Production environment variables are configured through the hosting dashboards.



\## 🔐 Security



\- Environment files are excluded using `.gitignore`.

\- API keys and database credentials are stored as environment variables.

\- Authentication routes use JWT-based authentication.

\- Chat messages pass through moderation before appearing.



\## 🔮 Future Improvements



\- Integration with a licensed real-world cricket data provider.

\- Support for multiple simultaneous matches.

\- Improved AI match-context accuracy.

\- Advanced prediction analytics and historical statistics.

\- Enhanced monitoring and reliability.



\## 👩‍💻 Project



Built as a full-stack real-time cricket application to explore backend development, event-driven communication, database integration and AI-powered user experiences.



