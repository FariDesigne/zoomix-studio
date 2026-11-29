import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import {logDevSampleLicenseKeys} from './utils/license';

registerSW({immediate: true});
logDevSampleLicenseKeys();

createRoot(document.getElementById('root')!).render(<App />);
