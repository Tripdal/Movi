import '@fontsource-variable/baloo-2';
import './shell/style.css';
import { App } from './shell/app';

const root = document.querySelector<HTMLElement>('#app')!;
const gallery = new URLSearchParams(location.search).get('gallery');
// A look at single models and scenes, for whoever works on the art. Never loaded during play.
if (gallery === null) new App(root).start();
else void import('./dev/gallery').then((m) => m.showGallery(root, gallery));
