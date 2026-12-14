# Khata Bahi — Jewellers Surya Kumar and Sons

A production-ready **React Native (Expo + TypeScript + Expo Router)** udhaar & jewellery ledger app built for **Jewellers Surya Kumar and Sons** using **Firebase Free Tier (Spark Plan)**.

## Features
- **Dashboard Analytics:** Total Market Baaki, Total Jama Collected, Active Udhaar Customers, and Gaon-Wise (Village-Wise) Udhaar Breakdown cards (tap any village to open its pre-filtered Khata).
- **Khata Register & Multi-Filter:** Instant search across Customer Name, Father's Name (`S/O`), Village (`Gaon`), and Phone; filter by Village, Baaki/Settled status, Metal (`Gold`, `Silver`, `Old Exchange`), Date Range (`All Time`, `Today`, `This Month`, `Last 3 Months`, `Custom`), and Sort options.
- **Full Customer Ledger:** Segmented **Saman / Bills** & **Jama History (Installments)** with running balance, edit/delete support, and atomic `runTransaction` consistency (+ offline queued batch fallback).
- **Jewellery Sale Form:** Item quick-chips (`Mangalsutra`, `Payal`, `Chain`, `Ring`, etc.), live Baaki preview, and collapsible Jewellery Details (Weight in grams, Metal Purity, Old Gold/Silver Exchange deduction).
- **1-Click WhatsApp Reminder:** Opens `wa.me/91{phone}` with a customizable polite Hinglish ledger summary.
- **1-Click Backups & PDF Slips:** Customer PDF slips (`expo-print` + `expo-sharing`), full Market Udhaar PDF report, Customer Summary CSV, and Full Ledger CSV backups.
- **Security:** Firebase Email/Password authentication, strict `firestore.rules`, and optional 4-digit Quick App PIN stored in `expo-secure-store`.

## Firebase Setup (100% Free Tier Spark Plan)
1. Create a Firebase project in the [Firebase Console](https://console.firebase.google.com/).
2. Enable **Authentication → Email/Password**.
3. Create a **Cloud Firestore** database and deploy [`firestore.rules`](./firestore.rules):
   ```bash
   firebase deploy --only firestore:rules
   ```
4. Copy `.env.example` to `.env` and fill in your Firebase Web App config:
   ```bash
   cp .env.example .env
   ```
5. Start the app:
   ```bash
   npx expo start
   ```
