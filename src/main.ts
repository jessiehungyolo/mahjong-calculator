import './ui/table.css';
import { Table } from './ui/table.ts';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('#app not found');

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') ?? Number.NaN);
new Table(app, Number.isFinite(seed) ? seed : null);
