// Entry of the Playgama build: nothing of the game loads or draws before the Bridge is ready.
import { connect } from './platform';

await connect();
document.body.classList.remove('wait');
await import('./main');
