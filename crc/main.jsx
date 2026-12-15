import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import BookingPage from './BookingPage.jsx';

// Aceita /b/nome-da-barbearia (padrao) ou ?b=nome-da-barbearia
function getSlug() {
  const fromPath = window.location.pathname.match(/^\/b\/([a-z0-9-]+)\/?$/i);
  if (fromPath) return fromPath[1].toLowerCase();
  const fromQuery = new URLSearchParams(window.location.search).get('b');
  return fromQuery ? fromQuery.toLowerCase() : null;
}

const slug = getSlug();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {slug ? (
      <BookingPage slug={slug} />
    ) : (
      <main style={{ maxWidth: 520, margin: '0 auto', padding: 16, fontFamily: 'system-ui, sans-serif' }}>
        <h1>Link inválido</h1>
        <p>Acesse o endereço da sua barbearia, por exemplo: /b/nome-da-barbearia</p>
      </main>
    )}
  </StrictMode>
);
