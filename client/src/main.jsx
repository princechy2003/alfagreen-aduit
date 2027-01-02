import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
import { AuthProvider } from "./auth/AuthContext.jsx";
import "./styles.css";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <BrowserRouter basename="/">
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>
);

// Installable online app. Never cache business records or authenticated pages.
if(import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext){
 navigator.serviceWorker.register('/sw.js',{scope:'/'}).catch(()=>{});
}
