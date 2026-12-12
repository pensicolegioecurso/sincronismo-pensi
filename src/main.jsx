import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { AuthProvider } from "./features/auth/AuthContext";
import ConfirmSheetProvider from "./components/ConfirmSheetProvider";
import CookieConsent from "./components/privacy/CookieConsent";
import "./index.css";
import "./styles/chat-theme.css";   

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(
  <React.StrictMode>
    <AuthProvider>
      <ConfirmSheetProvider>
        <>
          <App />
          <CookieConsent />
        </>
      </ConfirmSheetProvider>
    </AuthProvider>
  </React.StrictMode>
);
