import type { Metadata } from 'next';
import { JoinScreen } from '@/features/listener/JoinScreen';

// Metadatos estáticos: con Cache Components, leer `params` en generateMetadata bloquea el prefetch de la ruta
// (DECISIONS, C04). El título del tour se pone en la pestaña desde el cliente (JoinScreen).
export const metadata: Metadata = {
  title: 'Escucha el tour en tu idioma',
  description: 'Traducción simultánea en tu móvil, sin instalar nada.',
  robots: { index: false },
};

// La sesión del oyente (layout) solo se monta en el cliente, cuando se conoce el idioma preferido; hasta entonces
// se pinta el esqueleto y este segmento no se renderiza en el servidor (DECISIONS, C04).
export const instant = false;

export default function JoinPage() {
  return <JoinScreen />;
}
