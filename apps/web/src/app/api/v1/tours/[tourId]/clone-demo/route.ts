// Forma de BRIEFING §6.2 (`POST /tours/:tourId/clone-demo`): el :tourId se ignora (ver docs/DECISIONS.md, A03).
import { POST as clone } from '../../clone-demo/route';

export const POST = (request: Request) => clone(request);
