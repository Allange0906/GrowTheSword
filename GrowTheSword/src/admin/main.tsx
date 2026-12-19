import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import AdminApp from './AdminApp';
import './admin.css';

createRoot(document.getElementById('root')!).render(
  <HashRouter>
    <AdminApp />
  </HashRouter>,
);
