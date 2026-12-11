import { loadClassic } from './load-classic.js';
// Moteur de crédit commun (js/features/loan-calc.ts), chargé avant realestate-calc.ts dans l'app : à injecter dans ses globales.
export const LOAN = loadClassic('js/features/loan-calc.ts', { exports: ['loanAddMonths', 'loanInsurance', 'loanSchedule', 'loanIsInFine', 'loanIsSteps', 'loanStepsPlan', 'LOAN_TYPES'] });
