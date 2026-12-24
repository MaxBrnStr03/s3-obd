import loadOC from '../vendor/replicad_single.js';
import { init, API } from './kernel.js';
onmessage = async ({ data: { id, fn, arg } }) => {
  try { postMessage({ id, ok: fn === 'init' ? (await init(loadOC, arg.wasm, arg.font), true) : await API[fn](arg) }); }
  catch (e) { postMessage({ id, err: e?.message || 'Interner Kernelfehler' }); }
};
