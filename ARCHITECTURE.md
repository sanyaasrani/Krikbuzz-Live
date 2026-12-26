

\# Krikbuzz Live — System Architecture



\## 1. Overview



Krikbuzz Live is a full-stack real-time cricket application. It uses a React frontend, a Node.js and Express backend, MongoDB for persistence, Socket.IO and native WebSocket for real-time communication, and Google Gemini for AI-powered match insights.



The deployed demo uses an automated cricket simulator to generate ball-by-ball events.



\## 2. High-Level Architecture



```text

&#x20;                 USERS / FANS

&#x20;                      |

&#x20;                      v

&#x20;            REACT + VITE FRONTEND

&#x20;                 (Vercel)

&#x20;                      |

&#x20;            HTTP API / WebSocket

&#x20;                      |

&#x20;                      v

&#x20;            NODE.JS + EXPRESS API

&#x20;                  (Render)

&#x20;                      |

&#x20;      +---------------+----------------+

&#x20;      |               |                |

&#x20;      v               v                v

&#x20; AUTH ROUTES     MATCH ROUTES     CHAT ROUTES

&#x20;      |               |                |

&#x20;      v               v                v

&#x20; JWT AUTH       MATCH SERVICES    MODERATION

&#x20;      |               |                |

&#x20;      +---------------+----------------+

&#x20;                      |

&#x20;                      v

&#x20;                 MONGODB

&#x20;                (Atlas)



&#x20;                      |

&#x20;             REAL-TIME SERVICES

&#x20;                      |

&#x20;            +---------+---------+

&#x20;            |                   |

&#x20;            v                   v

&#x20;         Socket.IO          WebSocket

&#x20;            |                   |

&#x20;            +---------+---------+

&#x20;                      |

&#x20;                      v

&#x20;               CONNECTED FANS



&#x20;                      |

&#x20;                      v

&#x20;               GEMINI AI SERVICE

&#x20;                      |

&#x20;                      v

&#x20;                MATCH INSIGHTS

```



\## 3. Frontend Architecture



\*\*Technology:\*\* React, Vite and CSS.



The frontend is responsible for rendering the match centre and handling user interactions.



Main responsibilities:



\- Display the live scoreboard.

\- Display ball-by-ball commentary.

\- Connect to backend APIs.

\- Establish real-time communication.

\- Handle user authentication.

\- Allow fans to submit predictions and chat messages.

\- Display AI-generated match insights.



The frontend uses `VITE\_API\_URL` to identify the backend API.



The Socket.IO client configuration is maintained in `client/src/socket.js`.



\## 4. Backend Architecture



\*\*Technology:\*\* Node.js and Express.js.



The backend exposes REST API routes and manages application services.



Main components:



| Component | Responsibility |

|---|---|

| `server.js` | Initializes Express, HTTP, Socket.IO and WebSocket |

| `config/db.js` | MongoDB connection |

| `controllers/` | Handles controller-level request logic |

| `middlewares/` | Authentication and request middleware |

| `models/` | MongoDB data models |

| `routes/` | REST API endpoints |

| `services/` | Match simulation, socket handling and AI moderation |



\### API Route Groups



\- `/api/auth` — Authentication operations.

\- `/api/matches` — Match information and ball data.

\- `/api/predictions` — Prediction submission and leaderboard operations.

\- `/api/chat` — Fan chat operations.



\## 5. Database Architecture



\*\*Database:\*\* MongoDB  

\*\*ODM:\*\* Mongoose



The application uses MongoDB collections through Mongoose models.



| Model | Purpose |

|---|---|

| User | User accounts and authentication data |

| Match | Match information |

| Ball | Ball-by-ball delivery records |

| Prediction | User predictions and scoring results |

| Chat | Fan chat messages |



MongoDB provides persistent storage for match events, user data, predictions and chat records.



\## 6. Real-Time Communication



The system uses two real-time communication mechanisms.



\### Socket.IO



Socket.IO manages fan connections and match subscriptions.



Main operations include:



1\. Establish a connection with the backend.

2\. Join a match room using a match ID.

3\. Replay missed ball events after reconnection.

4\. Receive real-time match events.

5\. Handle disconnections and reconnections.



The server uses match-specific rooms to distribute updates to subscribed clients.



\### Native WebSocket



A separate WebSocket endpoint is available at `/ws`.



Clients can subscribe to a match using its match ID and last received sequence number.



The server replays missed deliveries and maintains pending updates during replay.



Sequence numbers help the service organize delivery events.



\## 7. Demo Match Simulation



The backend includes an automated demo match simulator in `services/matchService.js`.



Its responsibilities include:



1\. Generate simulated cricket deliveries.

2\. Calculate delivery outcomes, including runs and wickets.

3\. Store ball records in MongoDB.

4\. Publish events to connected clients.

5\. Score eligible predictions after an over completes.



The simulator makes it possible to demonstrate real-time match updates without depending on an external live cricket data provider.



\## 8. Prediction System



The prediction system allows authenticated users to predict runs for an upcoming over.



The workflow:



1\. Frontend requests the next eligible prediction opportunity.

2\. User submits a predicted run total.

3\. Backend validates the prediction.

4\. Prediction is stored in MongoDB.

5\. Once the over completes, the actual runs are calculated.

6\. The scoring service compares predicted and actual runs.

7\. Points are awarded based on prediction accuracy.

8\. Leaderboard aggregates scored predictions.



\### Prediction Scoring



| Difference between prediction and actual runs | Points |

|---|---:|

| Exact prediction | 10 |

| Difference of 1 | 7 |

| Difference of 2 | 5 |

| Difference of 3 | 3 |

| Difference of 4 | 1 |

| Difference greater than 4 | 0 |



\## 9. Authentication and Fan Chat



\### Authentication



The authentication system uses backend authentication routes and JWT-based authorization middleware.



Protected operations require valid authentication.



\### Fan Chat



The chat service allows authenticated fans to exchange match-related messages.



Messages are checked through the moderation service before being accepted for display.



The chat feature uses backend APIs and MongoDB persistence.



\## 10. AI Match Insights



\*\*AI Provider:\*\* Google Gemini API.



The Ask the Match AI feature provides answers to questions about match performance and recent deliveries.



Workflow:



1\. User submits a question through the frontend.

2\. Backend receives the question.

3\. Backend prepares available match context.

4\. Gemini API generates an answer using the supplied context.

5\. The response is returned to the frontend.

6\. The frontend displays the answer.



The moderation service also handles temporary AI service failures through retries and fallback model handling.



\## 11. Deployment Architecture



| Layer | Platform |

|---|---|

| Frontend hosting | Vercel |

| Backend hosting | Render |

| Database | MongoDB Atlas |

| AI service | Google Gemini |



Production configuration is provided through environment variables.



The frontend communicates with the backend using HTTPS and secure WebSocket connections.



\## 12. Environment Configuration



\### Backend



\- `PORT`

\- `MONGODB\_URI`

\- `JWT\_SECRET`

\- `GEMINI\_API\_KEY`

\- `CLIENT\_URL`



\### Frontend



\- `VITE\_API\_URL`



Secrets are configured through hosting environment settings and must not be committed to the public repository.



\## 13. Reliability and Security Considerations



\- CORS restricts browser access to the configured frontend origin.

\- Helmet provides HTTP security headers and Content Security Policy.

\- JWT middleware protects authenticated operations.

\- Database credentials and AI keys are kept outside source code.

\- WebSocket reconnection and replay mechanisms help clients recover missed match events.

\- AI moderation helps screen chat messages.



\## 14. Future Architecture Improvements



\- Integrate a licensed live cricket data provider.

\- Support multiple concurrent matches and match-specific simulators.

\- Improve AI context freshness and consistency.

\- Add more detailed monitoring and structured logging.

\- Add automated backend and frontend tests.

\- Improve deployment reliability and production resource capacity.



\---



\*\*Krikbuzz Live\*\* demonstrates full-stack application development, REST API design, database persistence, event-driven communication and AI integration.



