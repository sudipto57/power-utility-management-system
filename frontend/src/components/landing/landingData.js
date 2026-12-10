// All the text on the first page lives here, so it's easy to change.
// (Colour classes are written out in full so Tailwind can find them.)

// ✓ points in the hero (top of the page)
export const HERO_POINTS = [
  'See your monthly bills and paid / unpaid status any time',
  'Report outages and track every complaint until it is solved',
  'Admins manage customers, meters, readings and reports',
];

// Small numbers strip under the hero points
export const STATS = [
  { value: '15', label: 'Core features' },
  { value: '2', label: 'Login roles' },
  { value: '7', label: 'Request types' },
  { value: '24/7', label: 'Online access' },
];

// Vision section
export const VISION = [
  {
    icon: 'target',
    title: 'Our vision',
    text: 'Reliable power for every home and business, with bills that people can understand and trust.',
  },
  {
    icon: 'bolt',
    title: 'Our mission',
    text: 'Replace paper registers with one simple online system for customers, meters, bills and complaints.',
  },
  {
    icon: 'shield',
    title: 'Our promise',
    text: 'Clear and safe: every bill shows its units, its rate and tax, every request shows its status, every role sees only its own pages.',
  },
];

// Category chips for the search area (like the reference sites)
export const CATEGORIES = ['All', 'Customers', 'Meters', 'Billing', 'Payments', 'Support', 'Reports', 'Security'];

// Overview / services cards (the search and chips filter these)
export const SERVICES = [
  {
    title: 'Customer profiles',
    category: 'Customers',
    icon: 'users',
    text: 'Every customer with contact details, type (Residential or Commercial) and status in one place.',
  },
  {
    title: 'Connections & meters',
    category: 'Meters',
    icon: 'plug',
    text: 'Each electricity connection has its own meter number, phase type and full history.',
  },
  {
    title: 'Meter readings',
    category: 'Meters',
    icon: 'gauge',
    text: 'Monthly readings are checked, so a new reading can never be lower than the last one.',
  },
  {
    title: 'Monthly bills',
    category: 'Billing',
    icon: 'receipt',
    text: 'One bill per month: every unit at the rate of its band, with tax and the due date added automatically.',
  },
  {
    title: 'Paid / unpaid tracking',
    category: 'Payments',
    icon: 'wallet',
    text: 'A payment updates the bill straight away: Unpaid, Partially Paid, Paid or Overdue.',
  },
  {
    title: 'Requests & complaints',
    category: 'Support',
    icon: 'complaint',
    text: 'Customers report outages or meter problems and follow each request until it is resolved.',
  },
  {
    title: 'Reports & dashboard',
    category: 'Reports',
    icon: 'chart',
    text: 'Charts for revenue, collections and open requests show the admin team the whole picture.',
  },
  {
    title: 'Role-based login',
    category: 'Security',
    icon: 'key',
    text: 'Admins and customers log in from their own tab and only see the pages made for their role.',
  },
];

// "How it works" steps for a new customer
export const STEPS = [
  { icon: 'user', title: 'Sign up', text: 'Create your customer account in a minute. No paperwork.' },
  { icon: 'plug', title: 'Get connected', text: 'Our team links your electricity connection and meter to your account.' },
  { icon: 'receipt', title: 'Track & pay', text: 'See monthly bills, check paid / unpaid status and raise requests online.' },
];

// FAQ (each one opens like a dropdown)
export const FAQS = [
  {
    q: 'Who can sign up?',
    a: 'Only customers. Admin (staff) accounts are created by the system administrator, so there is no sign up on the Admin tab.',
  },
  {
    q: 'Why is there a Customer / Admin switch?',
    a: 'It is a role-based login. Each account can only log in from its own tab, and then it opens its own dashboard.',
  },
  {
    q: 'How is my bill calculated?',
    a: 'From your meter readings: the units you used in the month × the rate of the band they fall in (the more units, the higher the rate), plus a fixed charge and tax. Each bill is for last month and is due 10 days after it is made.',
  },
  {
    q: 'I signed up but I see no bills yet. Why?',
    a: 'That is normal. Bills appear after an admin links your meter and enters your first reading.',
  },
  {
    q: 'How do I report a power outage?',
    a: 'Log in, open Requests, press New request and choose "Power Outage". You can follow its status there.',
  },
];

// Navbar "Help" dropdown
export const HELP_LINKS = [
  { href: '#estimator', icon: 'calculator', title: 'Bill estimator', text: 'See what your bill will be' },
  { href: '#how', icon: 'activity', title: 'How it works', text: 'Three simple steps' },
  { href: '#faq', icon: 'info', title: 'FAQ', text: 'Quick answers' },
  { href: '#support', icon: 'complaint', title: 'Support', text: 'Send us a problem, we email you back' },
  { href: '#feedback', icon: 'send', title: 'Give feedback', text: 'Tell us how to improve' },
  { href: '#contact', icon: 'mail', title: 'Contact us', text: 'Phone, email and address' },
];

// Footer contact details - change these to your team's real details
export const CONTACT = {
  email: 'pums.admins@gmail.com', // the team's real inbox (chosen by the team, 18 Nov 2026)
  phone: '+880 1303-437131',
  address: 'Dhaka, Bangladesh',
};

// Social media icons in the footer - replace '#' with your real page links
export const SOCIALS = [
  { icon: 'facebook', label: 'Facebook', href: '#' },
  { icon: 'instagram', label: 'Instagram', href: '#' },
  { icon: 'linkedin', label: 'LinkedIn', href: '#' },
  { icon: 'youtube', label: 'YouTube', href: '#' },
  { icon: 'github', label: 'GitHub', href: 'https://github.com/sudipto57/power-utility-management-system' },
];
