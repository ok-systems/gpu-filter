import type { Category, Feature, Gender } from "../../core/src/types.ts";

export const categoryAliases: [Category, string[]][] = [
  ["socks", ["sock", "socks"]],
  ["jacket", ["jacket", "jackets", "coat", "coats"]], ["hoodie", ["hoodie", "hoodies"]],
  ["vest", ["vest", "vests"]], ["sweatshirt", ["sweatshirt", "sweatshirts"]],
  ["joggers", ["jogger", "joggers", "sweatpants"]], ["pants", ["pant", "pants", "trousers", "chinos"]],
  ["shorts", ["short", "shorts"]], ["boardshorts", ["boardshort", "boardshorts", "board shorts"]],
  ["leggings", ["legging", "leggings"]], ["shirt", ["shirt", "shirts", "button down", "button-down"]],
  ["t-shirt", ["t-shirt", "t-shirts", "t shirt", "t shirts", "tee", "tees"]],
  ["polo", ["polo", "polos", "polo shirt", "polo shirts"]],
  ["tank", ["tank", "tanks", "tank top", "tank tops"]], ["top", ["top", "tops"]],
  ["bra", ["bra", "bras", "sports bra", "sports bras"]], ["dress", ["dress", "dresses"]],
  ["skirt", ["skirt", "skirts"]], ["shoes", ["shoe", "shoes", "sneakers"]],
  ["hat", ["hat", "hats", "cap", "caps"]], ["bag", ["bag", "bags"]],
  ["underwear", ["underwear", "boxer briefs"]], ["accessory", ["accessory", "accessories"]],
];
export const genderAliases: [Gender, string[]][] = [
  ["mens", ["men", "mens", "men's", "male"]], ["womens", ["women", "womens", "women's", "female"]],
];
export const featureAliases: [Feature, string[]][] = [
  ["water-resistant", ["water-resistant", "water resistant"]],
  ["waterproof", ["waterproof", "water-proof"]],
  ["moisture-wicking", ["moisture-wicking", "moisture wicking"]],
  ["quick-drying", ["quick-drying", "quick drying"]], ["anti-odor", ["anti-odor", "anti odor"]],
  ["4-way-stretch", ["4-way stretch", "four-way stretch", "four way stretch"]],
  ["2-way-stretch", ["2-way stretch", "two-way stretch", "two way stretch"]],
  ["recycled-content", ["recycled content", "made with recycled content"]],
];
export const colorGroupAliases: [string, string[]][] = [
  ...["black", "blue", "brown", "green", "orange", "pink", "purple", "red", "white"].map(c => [c, [c]] as [string, string[]]),
  ["grey", ["grey", "gray"]], ["natural / tan", ["natural", "tan", "beige"]],
  ["yellow / gold", ["yellow", "gold"]],
];
export const sizeAliases: [string, string[]][] = [
  ["XXS", ["xxs", "extra extra small"]], ["XS", ["xs", "extra small"]],
  ["S", ["s", "small"]], ["M", ["m", "medium"]], ["L", ["l", "large"]],
  ["XL", ["xl", "extra large"]], ["XXL", ["xxl", "extra extra large"]], ["3XL", ["3xl"]],
];
export const filler = new Set(["show", "me", "find", "i", "want", "would", "like", "please", "some", "any", "few", "a", "an", "the", "that", "for", "with", "in", "and", "too", "of", "vuori", "include", "including", "are", "is", "which", "thar", "these", "those", "looking", "look", "get", "need", "could", "can", "you", "hey", "thanks", "products", "items", "options", "made", "from", "i'm", "am", "i'd", "do", "have", "price"]);

export const giftAliases = ["gift", "gifts", "present", "presents", "gift ideas"];
export const materialAliases: [import("../../core/src/types.ts").Material, string[]][] = [["acrylic", ["acrylic", "acrylic"]], ["aluminum", ["aluminum", "aluminum"]], ["bamboo", ["bamboo", "bamboo"]], ["carbon-fiber", ["carbon-fiber", "carbon fiber"]], ["cashmere", ["cashmere", "cashmere"]], ["cork", ["cork", "cork"]], ["cotton", ["cotton", "cotton"]], ["cupro", ["cupro", "cupro"]], ["down", ["down", "down"]], ["elastane", ["elastane", "elastane"]], ["elastomultiester", ["elastomultiester", "elastomultiester"]], ["eva", ["eva", "eva"]], ["faux-leather", ["faux-leather", "faux leather"]], ["foam", ["foam", "foam"]], ["hemp", ["hemp", "hemp"]], ["leather", ["leather", "leather"]], ["lenzing-ecovero", ["lenzing-ecovero", "lenzing ecovero"]], ["linen", ["linen", "linen"]], ["lyocell", ["lyocell", "lyocell"]], ["microsuede", ["microsuede", "microsuede"]], ["modal", ["modal", "modal"]], ["neoprene", ["neoprene", "neoprene"]], ["nylon", ["nylon", "nylon"]], ["paper", ["paper", "paper"]], ["polyamide", ["polyamide", "polyamide"]], ["polyester", ["polyester", "polyester"]], ["polypropylene", ["polypropylene", "polypropylene"]], ["polyurethane", ["polyurethane", "polyurethane"]], ["rayon", ["rayon", "rayon"]], ["rubber", ["rubber", "rubber"]], ["silk", ["silk", "silk"]], ["stainless-steel", ["stainless-steel", "stainless steel"]], ["suede", ["suede", "suede"]], ["tencel", ["tencel", "tencel"]], ["tyvek", ["tyvek", "tyvek"]], ["viscose", ["viscose", "viscose"]], ["wood", ["wood", "wood"]], ["wool", ["wool", "wool"]]];
materialAliases.find(([m]) => m === "elastane")![1].push("spandex", "lycra");
materialAliases.find(([m]) => m === "down")![1].push("duck down", "goose down");

materialAliases.find(([m]) => m === "wool")![1].push("woll");
