import { StrictMode, useState, useEffect } from "react"
import ReactDOM from "react-dom/client"
import { QueryClientProvider } from "@tanstack/react-query"
import App from "./App"
import { GoogleOAuthProvider } from "@react-oauth/google"
import "./index.css"
import { bootstrapAuthSession } from "./services/api"
import { initializeClientErrorTracking } from "./lib/errorTracking"
import { initMetricsReporter } from "./lib/metricsReporter"
import { logger } from "./utils/logger"
import { queryClient } from "./lib/queryClient"

initializeClientErrorTracking()
initMetricsReporter()
logger.logUserAction("app_start", { url: location.href })

function AppLoading() {
  return (
    <div style={{display:"flex",minHeight:"100vh",alignItems:"center",justifyContent:"center",background:"#09090b"}}>
        <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:18}}>
          <div
            aria-label="Loading"
            role="status"
            style={{display:"flex",height:48,alignItems:"center",gap:5}}
          >
            {[0,0.15,0.3,0.45,0.6].map((d,i) => (
              <div
                key={i}
                style={{
                  height:32,
                  width:6,
                  borderRadius:999,
                  background:"#c8f55a",
                  boxShadow:"0 0 12px rgba(200, 245, 90, 0.22)",
                  animation:"app-loading-wave 1.15s ease-in-out infinite",
                  animationDelay:`${d}s`,
                }}
              />
            ))}
          </div>
          <p style={{color:"#a1a1aa",fontSize:13,letterSpacing:"0.01em",margin:0}}>Waking up server, one moment...</p>
        </div>
    </div>
  )
}

function Root() {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    bootstrapAuthSession().finally(() => setReady(true))
  }, [])

  if (!ready) {
    return <AppLoading />
  }

  return (
    <GoogleOAuthProvider clientId={import.meta.env.VITE_GOOGLE_CLIENT_ID}>
      <StrictMode>
        <QueryClientProvider client={queryClient}>
          <App />
        </QueryClientProvider>
      </StrictMode>
    </GoogleOAuthProvider>
  )
}

ReactDOM.createRoot(document.getElementById("root")!).render(<Root />)

