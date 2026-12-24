import ReactDOM from 'react-dom/client'
import { ThemeProvider } from './lib/theme-context'
import App from './App'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <ThemeProvider>
    <App />
  </ThemeProvider>
)
