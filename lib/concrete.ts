// The dark-concrete backdrop used across GCore (scanner home,
// login, and now the Step 5 public pages). Existing screens define
// it inline; new public components share this copy so the texture
// stays identical everywhere. Do not restyle — this is the brand.

export const concreteStyle = {
  backgroundColor: '#161719',
  backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.75' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)' opacity='0.06'/%3E%3C/svg%3E")`,
} as const;
