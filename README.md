<div align="center">

# 🌱 UMAGRI

### Better Farming Starts with Shared Knowledge

An AI-powered agricultural community platform for Filipino farmers.

[![Live Website](https://img.shields.io/badge/Live_Website-UMAGRI-2E7D32?style=for-the-badge&logo=netlify&logoColor=white)](https://umagri.netlify.app/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)
[![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)
[![Gemini](https://img.shields.io/badge/Google_Gemini-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white)](https://ai.google.dev/)

[Visit Website](https://umagri.netlify.app/) · [Report a Bug](https://github.com/DionceBohol/Umagri/issues) · [Request a Feature](https://github.com/DionceBohol/Umagri/issues)

</div>

---

## 📖 About the Project

UMAGRI is a community-driven agricultural web application designed to help Filipino farmers identify, discuss, and address common crop and livestock problems through shared experiences, collaborative problem-solving, and artificial intelligence.

Farmers can document agricultural problems, discover similar community reports, exchange practical solutions, and share the outcomes of their experiences.

By combining local farming knowledge with AI-assisted guidance, UMAGRI aims to make agricultural information more accessible, relevant, and collaborative.

## 🎯 Project Objectives

- Provide a centralized platform for sharing agricultural problems.
- Encourage collaboration among farmers across different regions.
- Preserve practical farming knowledge and experiences.
- Help farmers discover relevant community-tested solutions.
- Improve accessibility through multilingual support.
- Integrate artificial intelligence with community knowledge.

---

## ✨ Key Features

### 🤖 Uma AI Assistant

Uma is an AI-powered agricultural assistant integrated with Google Gemini.

- Agricultural question answering
- Crop and livestock assistance
- AI-generated suggestions for community reports
- Retrieval-Augmented Generation (RAG)
- Community case references and clickable reports
- Private saved conversations
- Multilingual conversations

### 🌾 Community Reporting

- Create and manage agricultural reports
- Upload supporting photographs and videos
- Categorize reports into crops or livestock
- Specify agricultural regions
- Choose between public and private reports
- Edit and delete personal reports

### 💬 Community Engagement

- Like agricultural reports
- Comment and reply to discussions
- Vote for helpful solutions
- Accept community-provided solutions
- Receive activity notifications
- Report inappropriate content and accounts

### ✅ Farmer-Verified Solutions

- Browse accepted community solutions
- Rank solutions through helpful votes
- Document follow-up outcomes
- Upload before-and-after photographs
- Track whether reported problems were resolved

### 🔍 Intelligent Search

- Search for similar agricultural problems
- Recognize related agricultural terms and synonyms
- Filter reports by region and category
- Discover relevant community experiences

### 📊 Agricultural Insights

- Popular agricultural cases
- Commonly reported farming problems
- Regional report distribution
- Emerging agricultural trends
- Community-generated statistics

### 🌐 Multilingual Support

- English
- Filipino
- Cebuano / Bisaya
- AI-powered report translation

### 👤 User Management

- Account registration and authentication
- Password recovery
- Personal timeline
- Farmer profiles and reputation
- Account settings
- Dark mode
- Account deletion

---

## 🧠 How Uma AI Works

UMAGRI integrates Retrieval-Augmented Generation (RAG) to supplement AI-generated responses with relevant agricultural experiences from its community database.

```mermaid
flowchart TD
    A[Farmer asks Uma a question] --> B[Identify relevant agricultural terms]
    B --> C[Search shared resolved cases]
    C --> D{Relevant cases found?}
    D -->|Yes| E[Retrieve farmer-reported outcomes]
    D -->|No| F[General AI guidance]
    E --> G[Google Gemini]
    F --> G
    G --> H[Generate response]
    H --> I[Display answer and available references]
```

Uma distinguishes between:

| Information Source | Description |
|---|---|
| Farmer-reported outcomes | Experiences with documented resolution |
| Related community reports | Similar cases with accepted answers |
| General AI guidance | Suggestions generated using AI knowledge |

Community acceptance does not constitute professional agricultural verification.

---

## 🛠️ Technology Stack

| Technology | Purpose |
|---|---|
| HTML5 | Application structure |
| CSS3 | Interface styling |
| Tailwind CSS | Responsive design |
| TypeScript | Application logic |
| Vite | Development and build tooling |
| Supabase | Backend services |
| PostgreSQL | Relational database |
| Supabase Auth | User authentication |
| Supabase Storage | Media storage |
| Supabase Edge Functions | Server-side operations |
| Google Gemini API | Artificial intelligence |
| Netlify | Website hosting and deployment |
| GitHub | Version control |

---

## 📱 Responsive Design

UMAGRI is designed to accommodate different screen sizes and devices.

- Desktop computers
- Laptops
- Tablets
- Smartphones

The interface uses a nature-inspired green color palette, accessible navigation, and responsive layouts.

---

## 🚀 Getting Started

### Prerequisites

- Node.js
- npm
- Supabase account
- Google Gemini API key

### Installation

Clone the repository.

```bash
git clone https://github.com/DionceBohol/Umagri.git
```

Navigate to the project directory.

```bash
cd Umagri
```

Install dependencies.

```bash
npm install
```

### Environment Variables

Create a `.env.local` file in the project root.

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
VITE_RECOVERY_OTP=true
```

Configure the database using the SQL scripts and documentation located in the `supabase` directory.

- [Database Setup](./supabase/README.md)
- [Uma AI Setup](./supabase/UMA.md)

Store the Gemini API key in Supabase Edge Function Secrets.

### Run Locally

```bash
npm run dev
```

### Build for Production

```bash
npm run build
```

### Preview Production Build

```bash
npm run preview
```

---

## 🔐 Security and Privacy

UMAGRI incorporates the following security measures:

- Supabase authentication
- Row Level Security (RLS)
- User-specific data access
- Private report visibility
- Server-side API key management
- Protected AI requests
- Content reporting and moderation

Sensitive credentials must never be committed to the repository.

---

## ☁️ Deployment

UMAGRI is hosted on Netlify with GitHub integration.

| Configuration | Value |
|---|---|
| Production Branch | main |
| Build Command | npm run build |
| Publish Directory | dist |
| Hosting Provider | Netlify |
| Backend Provider | Supabase |

### Live Website

🌐 **[https://umagri.netlify.app](https://umagri.netlify.app)**

---

## 🗺️ Future Improvements

- [ ] AI-powered agricultural image recognition
- [ ] Geographic mapping of agricultural problems
- [ ] Weather-based agricultural recommendations
- [ ] Professional agricultural expert verification
- [ ] Semantic vector search
- [ ] Offline accessibility
- [ ] Progressive Web App (PWA) support
- [ ] Additional Philippine regional languages
- [ ] Agricultural disease outbreak alerts
- [ ] Advanced agricultural analytics

---

## ⚠️ Disclaimer

UMAGRI provides community-shared agricultural experiences and AI-generated guidance for informational purposes.

Users are encouraged to consult qualified agricultural specialists, veterinarians, or local agricultural offices before making critical farming decisions.

---

## 👨‍💻 Developer

<div align="center">

### Dionce T. Bohol III

[![GitHub](https://img.shields.io/badge/GitHub-DionceBohol-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/DionceBohol)

Designed and developed with dedication to supporting Filipino farmers through technology.

---

**© 2026 UMAGRI. All rights reserved.**

*Better Farming Starts with Shared Knowledge.*

</div>
