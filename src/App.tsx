import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthProvider'
import { ProtectedRoute } from './auth/ProtectedRoute'
import { LibraryPage } from './pages/LibraryPage'
import { LoginPage } from './pages/LoginPage'
import { NotebookPage } from './pages/NotebookPage'
import { useAutoSync } from './sync/useAutoSync'

function AutoSync() {
  useAutoSync()
  return null
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<ProtectedRoute><LibraryPage /></ProtectedRoute>} />
      <Route path="/pasta/:folderId" element={<ProtectedRoute><LibraryPage /></ProtectedRoute>} />
      <Route path="/pastas" element={<ProtectedRoute><LibraryPage key="folders" view="folders" /></ProtectedRoute>} />
      <Route path="/cadernos" element={<ProtectedRoute><LibraryPage key="notebooks" view="notebooks" /></ProtectedRoute>} />
      <Route path="/favoritos" element={<ProtectedRoute><LibraryPage key="favorites" view="favorites" /></ProtectedRoute>} />
      <Route path="/pdfs" element={<ProtectedRoute><LibraryPage key="pdfs" view="pdfs" /></ProtectedRoute>} />
      <Route path="/caderno/:id" element={<ProtectedRoute><NotebookPage /></ProtectedRoute>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AutoSync />
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  )
}
