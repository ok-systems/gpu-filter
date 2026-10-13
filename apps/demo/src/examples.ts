import type { SourceSpan } from "gpu-filter";

interface Example {
  query: string;
  label: string;
  parts: { text: string; role?: SourceSpan["role"] }[];
}

// Curated display highlights; live query highlights come from the parser.
export const examples: Example[] = [
  {
    query: "grey pants over $50 but under $200",
    label: "A LITTLE SPECIFIC",
    parts: [
      {
        text: "grey",
        role: "color",
      },
      {
        text: "pants",
        role: "category",
      },
      {
        text: "over $50",
        role: "price",
      },
      {
        text: "but",
      },
      {
        text: "under $200",
        role: "price",
      },
    ],
  },
  {
    query: "cotton gifts under $100",
    label: "SOMETHING TO GIVE",
    parts: [
      {
        text: "cotton",
        role: "material",
      },
      {
        text: "gifts",
        role: "gift",
      },
      {
        text: "under $100",
        role: "price",
      },
    ],
  },
  {
    query: "Red, white or grey pants under $200",
    label: "A FEW COLOR OPTIONS",
    parts: [
      {
        text: "Red, white or grey",
        role: "color",
      },
      {
        text: "pants",
        role: "category",
      },
      {
        text: "under $200",
        role: "price",
      },
    ],
  },
  {
    query: "white socks under $50",
    label: "THE EVERYDAY ESSENTIALS",
    parts: [
      {
        text: "white",
        role: "color",
      },
      {
        text: "socks",
        role: "category",
      },
      {
        text: "under $50",
        role: "price",
      },
    ],
  },
  {
    query: "cotton or wool tops",
    label: "PICK YOUR MATERIAL",
    parts: [
      {
        text: "cotton or wool",
        role: "material",
      },
      {
        text: "tops",
        role: "category",
      },
    ],
  },
  {
    query: "women's black leggings size M",
    label: "JUST YOUR SIZE",
    parts: [
      {
        text: "women's",
        role: "gender",
      },
      {
        text: "black",
        role: "color",
      },
      {
        text: "leggings",
        role: "category",
      },
      {
        text: "size M",
        role: "size",
      },
    ],
  },
  {
    query: "quick drying shorts under $100",
    label: "READY TO MOVE",
    parts: [
      {
        text: "quick drying",
        role: "feature",
      },
      {
        text: "shorts",
        role: "category",
      },
      {
        text: "under $100",
        role: "price",
      },
    ],
  },
  {
    query: "cheap joggers",
    label: "WHEN WORDS ARE AMBIGUOUS",
    parts: [
      {
        text: "cheap",
        role: "issue",
      },
      {
        text: "joggers",
        role: "category",
      },
    ],
  },
];
