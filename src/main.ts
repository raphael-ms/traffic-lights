import { createRenderer } from './render/renderer';

const container = document.getElementById('app');
if (!container) throw new Error('#app container missing');

const view = createRenderer(container);
view.start();
