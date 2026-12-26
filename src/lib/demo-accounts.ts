/**
 * Public sign-ins for trying the app, created by `pnpm db:setup`. They hold no real data, and
 * these passwords are meant to be read by anyone.
 */
export const DEMO_ACCOUNTS = [
  {
    email: 'demo@twiggy.example',
    password: 'banana-leaf-lunch',
    profile: {
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      address_line: '14 Church Street, Ashok Nagar',
      default_budget: 500,
    },
  },
  {
    email: 'demo-nonveg@twiggy.example',
    password: 'banana-leaf-dinner',
    profile: {
      diet: 'nonveg',
      allergens: [],
      city: 'Hyderabad',
      address_line: '8 Road No. 12, Banjara Hills',
      default_budget: 1000,
    },
  },
] as const;
