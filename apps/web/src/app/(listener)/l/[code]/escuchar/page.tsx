import type { Metadata } from 'next';
import { Player } from '@/features/listener/Player';

export const metadata: Metadata = { title: 'Escuchando', robots: { index: false } };

// La sesión del oyente (layout) solo se monta en el cliente, cuando se conoce el idioma preferido; hasta entonces
// se pinta el esqueleto y este segmento no se renderiza en el servidor (DECISIONS, C04).
export const instant = false;

export default function PlayerPage() {
  return <Player />;
}
