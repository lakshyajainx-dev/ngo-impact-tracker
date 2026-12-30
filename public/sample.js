// Made-up activities, dated back from today so the dashboard always opens with a full year.
import { isoLocal } from './logic.js';

const rows = [
  // days ago, programme, place, people, volunteers, hours, spend, how counted
  [6, 'Reading circles', 'Ward 4 school', 42, 5, 3, 1850, 'signin'],
  [13, 'Health camp', 'Station Road hall', 118, 11, 6, 14200, 'signin'],
  [21, 'Reading circles', 'Lake colony library', 35, 4, 3, 1600, 'signin'],
  [34, 'Winter kits', 'Bus stand shelter', 160, 9, 4, 38400, 'headcount'],
  [41, 'Digital basics', 'Ward 4 school', 28, 3, 4, 2400, 'signin'],
  [55, 'Reading circles', 'Ward 4 school', 47, 5, 3, 1900, 'signin'],
  [63, 'Health camp', 'Mill village', 96, 10, 6, 12900, 'headcount'],
  [78, 'Digital basics', 'Lake colony library', 24, 3, 4, 2150, 'signin'],
  [92, 'Reading circles', 'Mill village', 31, 4, 3, 1500, 'headcount'],
  [104, 'Street play on hygiene', 'Station Road hall', 220, 14, 3, 6800, 'estimate'],
  [119, 'Reading circles', 'Ward 4 school', 44, 5, 3, 1750, 'signin'],
  [133, 'School kits', 'Ward 4 school', 130, 8, 5, 45500, 'signin'],
  [147, 'School kits', 'Mill village', 85, 7, 5, 29750, 'signin'],
  [160, 'Digital basics', 'Ward 4 school', 26, 3, 4, 2300, 'signin'],
  [176, 'Health camp', 'Lake colony library', 74, 9, 6, 10400, 'headcount'],
  [193, 'Reading circles', 'Lake colony library', 29, 4, 3, 1450, 'signin'],
  [210, 'Street play on hygiene', 'Mill village', 140, 12, 3, 5200, 'estimate'],
  [228, 'Reading circles', 'Ward 4 school', 38, 5, 3, 1700, 'signin'],
  [246, 'Health camp', 'Station Road hall', 102, 11, 6, 13100, 'signin'],
  [263, 'Digital basics', 'Lake colony library', 19, 3, 4, 1950, 'signin'],
  [284, 'Reading circles', 'Mill village', 27, 4, 3, 1400, 'headcount'],
  [301, 'Winter kits', 'Bus stand shelter', 125, 8, 4, 30000, 'headcount'],
  [322, 'Reading circles', 'Ward 4 school', 36, 5, 3, 1650, 'signin'],
];

export const sample = (now = new Date()) => rows.map(([ago, programme, place, people, volunteers, hours, spend, method], i) => ({
  id: `sample-${i + 1}`,
  date: isoLocal(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago)),
  programme, place, people, volunteers, hours, spend, method, notes: '', updatedAt: 1,
}));
