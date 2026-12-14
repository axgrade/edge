import { describeConformance } from '../src/index.js';
import { ReferenceAdapter } from './support/reference-adapter.js';

describeConformance((environment) => new ReferenceAdapter(environment));
