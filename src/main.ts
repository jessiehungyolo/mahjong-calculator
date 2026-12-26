import './ui/table.css';
import './ui/calculator.css';
import { Calculator } from './ui/calculator.ts';
import { Table } from './ui/table.ts';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('#app not found');

const params = new URLSearchParams(location.search);
if (params.has('play') || params.has('seed')) {
  const seed = Number(params.get('seed') ?? Number.NaN);
  new Table(app, Number.isFinite(seed) ? seed : null);
} else {
  new Calculator(app);
}
