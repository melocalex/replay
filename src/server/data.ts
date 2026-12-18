import { epochDayToIsoDate, isoDateToEpochDay } from '../domain/aggregate.js';
import type {
  Category,
  Country,
  Currency,
  PolicyRules,
  RawTransaction,
} from '../shared/contract.js';

export const DATA_VERSION = '2026.24w.v1';

// Fixed Sunday ending the 24-week window (Monday 2026-06-29 through Sunday 2026-12-13).
export const REFERENCE_END_DATE = '2026-12-13';
export const TOTAL_DATASET_WEEKS = 24;

// R1: Current policy owned strictly by the server.
export const CURRENT_POLICY: PolicyRules = {
  autoApprovalLimitCents: 50_000,
  receiptThresholdCents: 10_000,
  flagWeekend: false,
  blockGambling: false,
};

// USD per 1 major unit of local currency, scaled by 1_000_000, keyed by calendar month YYYY-MM.
export const FX_RATES_MICROS: Readonly<Record<string, Readonly<Record<Currency, number>>>> = {
  '2026-06': { USD: 1_000_000, BRL: 198_000, MXN: 54_500 },
  '2026-07': { USD: 1_000_000, BRL: 195_000, MXN: 54_000 },
  '2026-08': { USD: 1_000_000, BRL: 192_000, MXN: 53_200 },
  '2026-09': { USD: 1_000_000, BRL: 190_000, MXN: 52_500 },
  '2026-10': { USD: 1_000_000, BRL: 188_000, MXN: 51_800 },
  '2026-11': { USD: 1_000_000, BRL: 186_000, MXN: 51_200 },
  '2026-12': { USD: 1_000_000, BRL: 185_000, MXN: 50_800 },
};

export function lookupFxRateMicros(localDate: string, currency: Currency): number {
  if (currency === 'USD') return 1_000_000;
  const month = localDate.slice(0, 7);
  const monthRates = FX_RATES_MICROS[month];
  if (!monthRates) {
    throw new Error(`Missing FX rate table entry for month ${month}`);
  }
  return monthRates[currency];
}

interface EmployeeSeed {
  readonly id: string;
  readonly name: string;
  readonly team: string;
  readonly country: Country;
  readonly currency: Currency;
}

const FIRST_NAMES_US = ['Elena', 'Marcus', 'David', 'Hannah', 'Noah', 'Claire', 'Julian', 'Maya', 'Owen', 'Nora'];
const LAST_NAMES_US = ['Rostova', 'Vance', 'Chen', 'Brooks', 'Patel', 'Foster', 'Kim', 'Hayes', 'Reed', 'Bennett'];
const FIRST_NAMES_BR = ['Beatriz', 'Rafael', 'Camila', 'Thiago', 'Fernanda', 'Bruno', 'Larissa', 'Diego', 'Mariana', 'Felipe'];
const LAST_NAMES_BR = ['Silva', 'Santos', 'Oliveira', 'Souza', 'Costa', 'Ferreira', 'Ribeiro', 'Almeida', 'Lima', 'Gomes'];
const FIRST_NAMES_MX = ['Valeria', 'Mateo', 'Sofia', 'Santiago', 'Ximena', 'Emiliano', 'Regina', 'Sebastian', 'Renata', 'Daniel'];
const LAST_NAMES_MX = ['Hernandez', 'Garcia', 'Martinez', 'Lopez', 'Gonzalez', 'Perez', 'Sanchez', 'Ramirez', 'Torres', 'Flores'];
const TEAMS = ['Sales', 'Engineering', 'Operations', 'Marketing', 'Finance', 'Customer Support'] as const;

const MERCHANTS_BY_CATEGORY: Readonly<Record<Category, readonly string[]>> = {
  travel: ['Skyline Air', 'Metro Rail Express', 'Pacific Fleet Rides', 'AeroLink Shuttles'],
  software: ['CloudPulse SaaS', 'VectorGrid Tools', 'DevStack Registry', 'MetricFlow Cloud'],
  meals: ['Harbor Bistro', 'Verde Kitchen', 'Solis Taqueria', 'Cedar Cafe'],
  supplies: ['Apex Office Depot', 'Stationery Works', 'CoreTech Peripherals', 'Workspace Direct'],
  lodging: ['Summit Suites', 'Grand Harbor Hotel', 'Plaza Central Inn', 'Bayside Residence'],
  gambling: ['Royal Flush Casino', 'Lucky Spin Sportsbook', 'Jackpot Arena'],
};

function createPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function buildEmployees(): readonly EmployeeSeed[] {
  const employees: EmployeeSeed[] = [];
  for (let i = 0; i < 60; i += 1) {
    const id = `EMP-${String(i + 1).padStart(3, '0')}`;
    const team = TEAMS[i % TEAMS.length] ?? 'Sales';
    if (i < 30) {
      const first = FIRST_NAMES_US[i % 10] ?? 'Elena';
      const last = LAST_NAMES_US[(i * 3) % 10] ?? 'Rostova';
      employees.push({ id, name: `${first} ${last}`, team, country: 'US', currency: 'USD' });
    } else if (i < 46) {
      const idx = i - 30;
      const first = FIRST_NAMES_BR[idx % 10] ?? 'Beatriz';
      const last = LAST_NAMES_BR[(idx * 3 + 1) % 10] ?? 'Silva';
      employees.push({ id, name: `${first} ${last}`, team, country: 'BR', currency: 'BRL' });
    } else {
      const idx = i - 46;
      const first = FIRST_NAMES_MX[idx % 10] ?? 'Valeria';
      const last = LAST_NAMES_MX[(idx * 3 + 2) % 10] ?? 'Garcia';
      employees.push({ id, name: `${first} ${last}`, team, country: 'MX', currency: 'MXN' });
    }
  }
  return employees;
}

function buildDemoTransactions(): readonly RawTransaction[] {
  // Four stable demo purchases in week 24 (Mon 2026-12-07..Sun 2026-12-13), all USD, with receipt, on weekdays.
  // Both merchants share "Northstar", which is unused by any generated merchant.
  return [
    {
      id: 'TX-DEMO-01',
      localDate: '2026-12-08', // Tuesday
      merchant: 'Northstar Travel Desk',
      category: 'travel',
      currency: 'USD',
      amountMinor: 28_000, // $280.00
      fxRateMicros: 1_000_000,
      fxMonth: '2026-12',
      hasReceipt: true,
      employeeId: 'EMP-001',
      employeeName: 'Elena Rostova',
      team: 'Sales',
      country: 'US',
    },
    {
      id: 'TX-DEMO-02',
      localDate: '2026-12-09', // Wednesday
      merchant: 'Northstar Travel Desk',
      category: 'travel',
      currency: 'USD',
      amountMinor: 70_000, // $700.00
      fxRateMicros: 1_000_000,
      fxMonth: '2026-12',
      hasReceipt: true,
      employeeId: 'EMP-002',
      employeeName: 'Marcus Brooks',
      team: 'Engineering',
      country: 'US',
    },
    {
      id: 'TX-DEMO-03',
      localDate: '2026-12-10', // Thursday
      merchant: 'Northstar Travel Desk',
      category: 'travel',
      currency: 'USD',
      amountMinor: 15_000, // $150.00
      fxRateMicros: 1_000_000,
      fxMonth: '2026-12',
      hasReceipt: true,
      employeeId: 'EMP-001',
      employeeName: 'Elena Rostova',
      team: 'Sales',
      country: 'US',
    },
    {
      id: 'TX-DEMO-04',
      localDate: '2026-12-11', // Friday
      merchant: 'Northstar Gaming Lounge',
      category: 'gambling',
      currency: 'USD',
      amountMinor: 65_000, // $650.00
      fxRateMicros: 1_000_000,
      fxMonth: '2026-12',
      hasReceipt: true,
      employeeId: 'EMP-003',
      employeeName: 'David Foster',
      team: 'Operations',
      country: 'US',
    },
  ];
}

function generateDataset(): readonly RawTransaction[] {
  const rand = createPrng(20261213);
  const employees = buildEmployees();
  const endDay = isoDateToEpochDay(REFERENCE_END_DATE);
  const startDay = endDay - TOTAL_DATASET_WEEKS * 7 + 1;
  const rows: RawTransaction[] = [...buildDemoTransactions()];

  let seq = 1;
  for (let week = 0; week < TOTAL_DATASET_WEEKS; week += 1) {
    const countThisWeek = week === TOTAL_DATASET_WEEKS - 1 ? 96 : 100;
    for (let j = 0; j < countThisWeek; j += 1) {
      const emp = employees[Math.floor(rand() * employees.length)];
      if (!emp) continue;
      const dayRoll = rand();
      // ~84% weekdays (Mon-Fri: 0..4), ~16% weekend (Sat-Sun: 5..6)
      const dayInWeek = dayRoll < 0.84 ? Math.floor(rand() * 5) : 5 + Math.floor(rand() * 2);
      const localDate = epochDayToIsoDate(startDay + week * 7 + dayInWeek);
      const fxMonth = localDate.slice(0, 7);
      const fxRateMicros = lookupFxRateMicros(localDate, emp.currency);

      const catRoll = rand();
      const category: Category =
        catRoll < 0.24
          ? 'meals'
          : catRoll < 0.46
            ? 'software'
            : catRoll < 0.66
              ? 'travel'
              : catRoll < 0.82
                ? 'supplies'
                : catRoll < 0.97
                  ? 'lodging'
                  : 'gambling';

      const merchants = MERCHANTS_BY_CATEGORY[category];
      const merchant = merchants[Math.floor(rand() * merchants.length)] ?? 'General Vendor';

      const tierRoll = rand();
      let targetUsdCents: number;
      if (tierRoll < 0.36) {
        targetUsdCents = 1_500 + Math.floor(rand() * 8_500); // $15..$100
      } else if (tierRoll < 0.78) {
        targetUsdCents = 10_000 + Math.floor(rand() * 35_000); // $100..$450
      } else {
        targetUsdCents = 45_000 + Math.floor(rand() * 50_000); // $450..$950
      }

      const amountMinor =
        emp.currency === 'USD'
          ? targetUsdCents
          : Math.max(100, Math.round((targetUsdCents * 1_000_000) / fxRateMicros));

      const hasReceipt = targetUsdCents <= 4_000 ? rand() < 0.65 : rand() < 0.86;
      const id = `TX-${String(seq).padStart(4, '0')}`;
      seq += 1;

      rows.push({
        id,
        localDate,
        merchant,
        category,
        currency: emp.currency,
        amountMinor,
        fxRateMicros,
        fxMonth,
        hasReceipt,
        employeeId: emp.id,
        employeeName: emp.name,
        team: emp.team,
        country: emp.country,
      });
    }
  }
  return rows;
}

export const TRANSACTIONS: readonly RawTransaction[] = generateDataset();
