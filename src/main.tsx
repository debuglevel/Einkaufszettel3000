import ReactDOM from 'react-dom/client'
import { ThemeProvider } from './lib/theme-context'
import App from './App'
import './index.css'
import { consumePairFragment, startSync } from './sync/syncController'

// Must run before rendering so the secret leaves the address bar immediately.
consumePairFragment()
void startSync()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <ThemeProvider>
    <App />
  </ThemeProvider>
)
