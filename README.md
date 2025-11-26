# kōsen

![License](https://img.shields.io/badge/license-MIT-blue.svg?style=flat-square)
![Docker](https://img.shields.io/badge/docker-ready-blue?style=flat-square&logo=docker)
![Next.js](https://img.shields.io/badge/Next.js-15-black?style=flat-square&logo=next.js)
![Bun](https://img.shields.io/badge/Runtime-Bun_v1.0+-orange?style=flat-square&logo=bun)
![TypeScript](https://img.shields.io/badge/TypeScript-5.0+-blue?style=flat-square&logo=typescript)

Streaming at the speed of light. A self-hosted torrent streaming platform with instant playback, HLS transcoding, and a modern Next.js interface — powered by Bun and NGINX.

> **Note:** This project is for educational purposes. Please respect copyright laws in your jurisdiction.

-----

## ⚡ Quick Start

Get the app running in 30 seconds using pre-built Docker images:

1.  **Clone the repository**
    ```bash
    git clone [https://github.com/not3zra/kousen.git](https://github.com/not3zra/kousen.git)
    cd kousen
    ```

2.  **Start all services** (pulls pre-built images from Docker Hub)
    ```bash
    docker compose up -d
    ```

3.  **Access the application**
    Open [http://localhost:8080](http://localhost:8080)


-----

## 📸 Preview

![Application Home](assets/home.png)
*Home Page: Modern, responsive interface built with Tailwind CSS*

![Video Player](assets/player.png)
*Video Player: HLS Streaming with automatic subtitle support*

-----

## 📑 Table of Contents

- [Overview](#-overview)
- [Key Features](#-key-features)
- [Tech Stack](#-tech-stack)
- [Architecture](#-architecture)
- [Installation](#-installation)
- [API Documentation](#-api-documentation)
- [Configuration](#-configuration)
- [Contributing](#-contributing)
- [License](#-license)

-----

## ⚡ Overview

kōsen enables instant video playback from torrent sources through a modern web interface. The application uses NGINX as a reverse proxy to route requests between the Next.js frontend and Bun backend, with built-in FFmpeg transcoding for format compatibility.

### ✨ Key Features

**🎬 Streaming & Playback**

- **Instant Streaming:** Start watching without waiting for full downloads.
- **Smart Transcoding:** Automatic HLS conversion for MKV, AVI, and MOV files via FFmpeg.
- **Direct Play:** Native MP4 streaming for maximum performance.
- **Subtitle Support:** Auto-extraction of embedded tracks and external SRTs.
- **Watch History:** Remembers where you left off.
- **Demo Mode:** One-click demo with Sintel (open source movie).

**🏗 Infrastructure**

- **Unified Proxy:** NGINX handles routing, compression, and caching on port `8080`.
- **Dockerized:** Pre-built images on Docker Hub for instant deployment.
- **Auto-Cleanup:** Intelligent purging of idle torrents (30-min timeout) to save disk space.
- **Real-Time:** WebSocket integration for live download stats.

**🔒 Security**

- **Auth:** JWT-based stateless authentication with HTTP-only cookies.
- **Protection:** bcrypt password hashing and strict CORS policies.
- **Privacy:** NGINX header forwarding for accurate IP logging.

-----

## 🛠 Tech Stack

| Component | Technology | Description |
|-----------|------------|-------------|
| **Frontend** | Next.js 15 | React 19, Tailwind CSS, Hls.js |
| **Backend** | Bun v1.0+ | FFmpeg, torrent-stream |
| **Database** | SQLite | Drizzle ORM for type-safe queries |
| **Proxy** | NGINX | Reverse proxy, Gzip, Load balancing |
| **DevOps** | Docker | Multi-stage builds, Docker Compose |

-----

## 📐 Architecture


![Architecture](assets/architecture.png)

-----

## 🚀 Installation

### Option A: Docker (Recommended - 30 seconds)

Run pre-built images from Docker Hub.

**Prerequisites:** Docker 20.10+, Docker Compose v2.0+

1.  **Clone & Run**
    ```bash
    git clone [https://github.com/not3zra/kousen.git](https://github.com/not3zra/kousen.git)
    cd kousen
    docker compose up -d
    ```

2.  **Access**
    Open `http://localhost:8080` and click **"demo video"** to try it out!

### Option B: Build from Source (For Developers)

For local development where you want to edit code.

**Prerequisites:** Docker 20.10+, Docker Compose v2.0+

1.  **Clone the repository**
    ```bash
    git clone [https://github.com/not3zra/kousen.git](https://github.com/not3zra/kousen.git)
    cd kousen/app/docker
    ```

2.  **Build & Launch**
    ```bash
    docker compose -f docker-compose.dev.yml build
    docker compose -f docker-compose.dev.yml up -d
    ```

3.  **Access**
    Open `http://localhost:8080`

### Option C: Manual Setup (No Docker)

For native development without Docker.

**Prerequisites:** Bun 1.0+, Node.js 20+, FFmpeg (in PATH)

1.  **Backend Setup**
    ```bash
    cd backend
    bun install
    bun run db:init
    bun run dev
    # Runs on port 3001
    ```

2.  **Frontend Setup**
    ```bash
    cd frontend
    npm install
    npm run dev
    # Runs on port 3000
    ```

-----

## 🎬 Try the Demo

No torrent on hand? The app includes a one-click demo:

**Demo Video:** Sintel (Open Source Movie by Blender Foundation)

```text
magnet:?xt=urn:btih:08ada5a7a6183aae1e09d831df6748d566095a10&dn=Sintel
```

Just click **"demo video"** on the home page, or paste the magnet link above.

-----

## 📖 API Documentation

All API requests are routed through NGINX at `http://localhost:8080/api/*`.

### 🔐 Authentication

| Method | Endpoint | Description |
|:------:|----------|-------------|
| `POST` | `/auth/register` | Create a new account |
| `POST` | `/auth/login` | Login and receive HTTP-only cookie |
| `GET`  | `/auth/me` | Validate session |

### 📥 Torrents

```http
POST /api/torrent/add
Content-Type: application/json

{
  "magnetLink": "magnet:?xt=urn:btih:..."
}
```

### 📺 Streaming

- **Direct Stream:** `GET /stream/:infoHash/:fileIndex`
- **HLS Playlist:** `GET /hls/:infoHash/:fileIndex/playlist.m3u8`
- **Subtitles:** `GET /captions/:infoHash/:fileIndex`

-----

## ⚙️ Configuration

### NGINX Config (`docker/default.conf`)

- **Port:** `8080`
- **Compression:** gzip enabled for text assets.
- **Buffering:** Disabled for video routes to reduce latency.

### Environment Variables

**Backend (optional `.env`)**

```properties
PORT=3001
JWT_SECRET=change_me
TORRENT_DOWNLOAD_PATH=./downloads
```

**Frontend (optional `.env.local`)**

```properties
NEXT_PUBLIC_BACKEND_URL=http://localhost:8080
```

-----

## 🤝 Contributing

Contributions are welcome! Please check out the [issues](https://github.com/not3zra/kousen/issues) or submit a PR.

1.  Fork the Project
2.  Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3.  Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4.  Push to the Branch (`git push origin feature/AmazingFeature`)
5.  Open a Pull Request

-----

## 📄 License

Distributed under the MIT License. See `LICENSE` for more information.

---

## 🐳 Docker Hub

Pre-built images are available on Docker Hub:

- **Backend:** `docker pull not3zra/kousen-backend:latest`
- **Frontend:** `docker pull not3zra/kousen-frontend:latest`
- **NGINX:** `docker pull not3zra/kousen-nginx:latest`

Or simply use `docker compose up -d` to pull and run all images automatically.