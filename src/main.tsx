import ReactDOM from 'react-dom/client'
import { ThemeProvider } from './lib/theme-context'
import App from './App'
import './index.css'
import { startSync } from './sync/syncController'

void startSync()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <ThemeProvider>
    <App />
  </ThemeProvider>
)
