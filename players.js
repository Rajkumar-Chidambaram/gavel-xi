'use strict';
const STATS = require('./stats');
/**
 * Player pool. Edit freely: this is the only file you need to touch to change
 * names, base prices or ratings.
 *
 * Format: [name, role, overseas (1/0), base price in lakh, rating out of 100]
 * Roles:  BAT batter, WK wicketkeeper, AR all-rounder, BOWL bowler
 *
 * Ratings and base prices are game-balance estimates, NOT official figures.
 */
const RAW = [
  // Batters
  ['Virat Kohli', 'BAT', 0, 200, 95],
  ['Shubman Gill', 'BAT', 0, 200, 93],
  ['Yashasvi Jaiswal', 'BAT', 0, 200, 92],
  ['Suryakumar Yadav', 'BAT', 0, 200, 92],
  ['Travis Head', 'BAT', 1, 200, 92],
  ['Shreyas Iyer', 'BAT', 0, 200, 91],
  ['Sai Sudharsan', 'BAT', 0, 200, 91],
  ['Rohit Sharma', 'BAT', 0, 200, 88],
  ['Ruturaj Gaikwad', 'BAT', 0, 200, 88],
  ['Tilak Varma', 'BAT', 0, 200, 89],
  ['Vaibhav Sooryavanshi', 'BAT', 0, 150, 89],
  ['Rajat Patidar', 'BAT', 0, 150, 87],
  ['Priyansh Arya', 'BAT', 0, 100, 85],
  ['Rinku Singh', 'BAT', 0, 150, 84],
  ['Shimron Hetmyer', 'BAT', 1, 150, 84],
  ['Tim David', 'BAT', 1, 150, 86],
  ['David Miller', 'BAT', 1, 150, 82],
  ['Dewald Brevis', 'BAT', 1, 150, 86],
  ['Tristan Stubbs', 'BAT', 1, 150, 86],
  ['Devdutt Padikkal', 'BAT', 0, 100, 80],
  ['Nehal Wadhera', 'BAT', 0, 75, 80],
  ['Shashank Singh', 'BAT', 0, 75, 82],
  ['Ayush Mhatre', 'BAT', 0, 75, 82],
  ['Ajinkya Rahane', 'BAT', 0, 100, 79],
  ['Abdul Samad', 'BAT', 0, 50, 76],
  ['Angkrish Raghuvanshi', 'BAT', 0, 50, 79],
  ['Prithvi Shaw', 'BAT', 0, 75, 74],
  ['Rahul Tripathi', 'BAT', 0, 75, 72],
  ['Karun Nair', 'BAT', 0, 50, 75],
  ['Sameer Rizvi', 'BAT', 0, 30, 74],
  ['Aniket Verma', 'BAT', 0, 30, 76],
  ['Rovman Powell', 'BAT', 1, 100, 77],
  ['Finn Allen', 'BAT', 1, 100, 81],
  ['Harry Brook', 'BAT', 1, 150, 84],
  ['Sherfane Rutherford', 'BAT', 1, 100, 79],

  // Wicketkeepers
  ['Heinrich Klaasen', 'WK', 1, 200, 92],
  ['Nicholas Pooran', 'WK', 1, 200, 91],
  ['Rishabh Pant', 'WK', 0, 200, 87],
  ['KL Rahul', 'WK', 0, 200, 90],
  ['Sanju Samson', 'WK', 0, 200, 89],
  ['Jos Buttler', 'WK', 1, 200, 90],
  ['Ishan Kishan', 'WK', 0, 200, 86],
  ['Phil Salt', 'WK', 1, 200, 89],
  ['Prabhsimran Singh', 'WK', 0, 150, 87],
  ['Quinton de Kock', 'WK', 1, 150, 85],
  ['Dhruv Jurel', 'WK', 0, 100, 82],
  ['Ryan Rickelton', 'WK', 1, 100, 84],
  ['Josh Inglis', 'WK', 1, 150, 84],
  ['Jitesh Sharma', 'WK', 0, 100, 83],
  ['MS Dhoni', 'WK', 0, 100, 78],
  ['Abishek Porel', 'WK', 0, 50, 78],
  ['Anuj Rawat', 'WK', 0, 30, 70],
  ['Kumar Kushagra', 'WK', 0, 30, 69],
  ['Rahmanullah Gurbaz', 'WK', 1, 100, 79],
  ['Tim Seifert', 'WK', 1, 75, 77],

  // All-rounders
  ['Abhishek Sharma', 'AR', 0, 200, 93],
  ['Hardik Pandya', 'AR', 0, 200, 92],
  ['Sunil Narine', 'AR', 1, 200, 92],
  ['Axar Patel', 'AR', 0, 200, 88],
  ['Ravindra Jadeja', 'AR', 0, 200, 87],
  ['Cameron Green', 'AR', 1, 200, 87],
  ['Marcus Stoinis', 'AR', 1, 150, 85],
  ['Mitchell Marsh', 'AR', 1, 200, 88],
  ['Andre Russell', 'AR', 1, 150, 83],
  ['Marco Jansen', 'AR', 1, 150, 87],
  ['Sam Curran', 'AR', 1, 150, 82],
  ['Will Jacks', 'AR', 1, 150, 84],
  ['Krunal Pandya', 'AR', 0, 150, 84],
  ['Shivam Dube', 'AR', 0, 150, 84],
  ['Washington Sundar', 'AR', 0, 150, 82],
  ['Nitish Kumar Reddy', 'AR', 0, 150, 80],
  ['Riyan Parag', 'AR', 0, 150, 83],
  ['Aiden Markram', 'AR', 1, 150, 85],
  ['Liam Livingstone', 'AR', 1, 150, 78],
  ['Glenn Maxwell', 'AR', 1, 150, 77],
  ['Azmatullah Omarzai', 'AR', 1, 100, 81],
  ['Mitchell Santner', 'AR', 1, 150, 83],
  ['Romario Shepherd', 'AR', 1, 100, 81],
  ['Rachin Ravindra', 'AR', 1, 100, 80],
  ['Wanindu Hasaranga', 'AR', 1, 100, 80],
  ['Venkatesh Iyer', 'AR', 0, 150, 77],
  ['Ashutosh Sharma', 'AR', 0, 75, 80],
  ['Naman Dhir', 'AR', 0, 50, 79],
  ['Shahbaz Ahmed', 'AR', 0, 50, 73],
  ['Rahul Tewatia', 'AR', 0, 75, 77],
  ['Vipraj Nigam', 'AR', 0, 50, 79],
  ['Ramandeep Singh', 'AR', 0, 50, 74],
  ['Harpreet Brar', 'AR', 0, 50, 78],
  ['Jacob Bethell', 'AR', 1, 100, 82],

  // Bowlers
  ['Jasprit Bumrah', 'BOWL', 0, 200, 97],
  ['Rashid Khan', 'BOWL', 1, 200, 88],
  ['Josh Hazlewood', 'BOWL', 1, 200, 92],
  ['Varun Chakaravarthy', 'BOWL', 0, 200, 91],
  ['Arshdeep Singh', 'BOWL', 0, 200, 90],
  ['Kuldeep Yadav', 'BOWL', 0, 200, 89],
  ['Prasidh Krishna', 'BOWL', 0, 150, 89],
  ['Mohammed Siraj', 'BOWL', 0, 200, 87],
  ['Trent Boult', 'BOWL', 1, 200, 88],
  ['Noor Ahmad', 'BOWL', 1, 150, 88],
  ['Mitchell Starc', 'BOWL', 1, 200, 87],
  ['Pat Cummins', 'BOWL', 1, 200, 87],
  ['Bhuvneshwar Kumar', 'BOWL', 0, 150, 86],
  ['Yuzvendra Chahal', 'BOWL', 0, 150, 86],
  ['Jofra Archer', 'BOWL', 1, 200, 86],
  ['Kagiso Rabada', 'BOWL', 1, 200, 86],
  ['Matheesha Pathirana', 'BOWL', 1, 150, 84],
  ['Harshit Rana', 'BOWL', 0, 100, 81],
  ['Harshal Patel', 'BOWL', 0, 150, 83],
  ['Sai Kishore', 'BOWL', 0, 100, 84],
  ['Ravi Bishnoi', 'BOWL', 0, 150, 81],
  ['Mohammed Shami', 'BOWL', 0, 150, 80],
  ['Lockie Ferguson', 'BOWL', 1, 100, 80],
  ['Khaleel Ahmed', 'BOWL', 0, 100, 81],
  ['T Natarajan', 'BOWL', 0, 100, 79],
  ['Deepak Chahar', 'BOWL', 0, 100, 79],
  ['Avesh Khan', 'BOWL', 0, 100, 79],
  ['Mayank Yadav', 'BOWL', 0, 75, 78],
  ['Digvesh Rathi', 'BOWL', 0, 50, 80],
  ['Yash Dayal', 'BOWL', 0, 75, 79],
  ['Suyash Sharma', 'BOWL', 0, 50, 78],
  ['Vaibhav Arora', 'BOWL', 0, 50, 79],
  ['Mukesh Kumar', 'BOWL', 0, 75, 77],
  ['Sandeep Sharma', 'BOWL', 0, 50, 79],
  ['Tushar Deshpande', 'BOWL', 0, 75, 75],
  ['Rahul Chahar', 'BOWL', 0, 50, 74],
  ['Akash Deep', 'BOWL', 0, 50, 75],
  ['Ishant Sharma', 'BOWL', 0, 50, 70],
  ['Yash Thakur', 'BOWL', 0, 30, 71],
  ['Karn Sharma', 'BOWL', 0, 30, 71],
  ['Maheesh Theekshana', 'BOWL', 1, 100, 78],
  ['Anrich Nortje', 'BOWL', 1, 100, 77],
  ['Gerald Coetzee', 'BOWL', 1, 75, 76],
  ['Nathan Ellis', 'BOWL', 1, 75, 81],
  ['Adam Zampa', 'BOWL', 1, 100, 80],
  ['Lungi Ngidi', 'BOWL', 1, 75, 78],
];

/**
 * Flags for overseas players; everyone else gets India's. Each code needs a picture in public/flags.
 * West Indies players show their own country, because West Indies is a team, not a country with a flag.
 */
const COUNTRIES = {
  au: ['Australia', 'Travis Head', 'Tim David', 'Josh Inglis', 'Cameron Green', 'Marcus Stoinis', 'Mitchell Marsh', 'Glenn Maxwell', 'Josh Hazlewood', 'Mitchell Starc', 'Pat Cummins', 'Nathan Ellis', 'Adam Zampa'],
  'gb-eng': ['England', 'Harry Brook', 'Jos Buttler', 'Phil Salt', 'Sam Curran', 'Will Jacks', 'Liam Livingstone', 'Jacob Bethell', 'Jofra Archer'],
  za: ['South Africa', 'David Miller', 'Dewald Brevis', 'Tristan Stubbs', 'Heinrich Klaasen', 'Quinton de Kock', 'Ryan Rickelton', 'Marco Jansen', 'Aiden Markram', 'Kagiso Rabada', 'Anrich Nortje', 'Gerald Coetzee', 'Lungi Ngidi'],
  nz: ['New Zealand', 'Finn Allen', 'Tim Seifert', 'Mitchell Santner', 'Rachin Ravindra', 'Trent Boult', 'Lockie Ferguson'],
  af: ['Afghanistan', 'Rahmanullah Gurbaz', 'Azmatullah Omarzai', 'Rashid Khan', 'Noor Ahmad'],
  lk: ['Sri Lanka', 'Wanindu Hasaranga', 'Matheesha Pathirana', 'Maheesh Theekshana'],
  tt: ['Trinidad and Tobago', 'Nicholas Pooran', 'Sunil Narine'],
  jm: ['Jamaica', 'Rovman Powell', 'Andre Russell'],
  gy: ['Guyana', 'Shimron Hetmyer', 'Sherfane Rutherford', 'Romario Shepherd'],
};
const FLAG = {};
for (const [code, [country, ...names]] of Object.entries(COUNTRIES)) for (const n of names) FLAG[n] = { code, country };

const ROLES = new Set(['BAT', 'WK', 'AR', 'BOWL']);
const seen = new Set();

const PLAYERS = RAW.map(([name, role, os, base, rating], id) => {
  // Fail at startup, not mid-auction, if someone makes a typo while editing.
  if (!name || seen.has(name)) throw new Error(`players.js: missing or duplicate name "${name}"`);
  if (!ROLES.has(role)) throw new Error(`players.js: bad role for ${name}`);
  if (!Number.isInteger(base) || base < 30 || base % 5) throw new Error(`players.js: base price for ${name} must be 30+ and a multiple of 5`);
  if (!(rating > 0 && rating <= 100)) throw new Error(`players.js: bad rating for ${name}`);
  seen.add(name);
  // Players you add yourself simply show no stats until stats.js has a line for them.
  const flag = os ? FLAG[name] || null : { code: 'in', country: 'India' };
  return { id, name, role, os: !!os, base, rating, flag, stats: STATS[name] || null };
});

module.exports = { PLAYERS };
