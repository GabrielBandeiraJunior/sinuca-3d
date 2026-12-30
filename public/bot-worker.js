import { chooseShot } from './shared/bot.js';
onmessage = e => postMessage(chooseShot(e.data.state, e.data.level));
