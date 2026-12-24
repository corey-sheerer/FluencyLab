import type { PermissiveIconName } from "@/components/ui/icon-allowlist";

export interface CatalogIconOption {
  readonly icon: PermissiveIconName;
  readonly label: string;
  readonly keywords: readonly string[];
}

export const DEFAULT_MODULE_ICON: PermissiveIconName = "lucide:book-open";

export const DEFAULT_RESOURCE_ICON: PermissiveIconName = "lucide:library";

export const DEFAULT_VISIBLE_ICON_COUNT = 20;

export const CURATED_CATALOG_ICONS: readonly CatalogIconOption[] = [
  {
    icon: "lucide:book-open",
    label: "Open book",
    keywords: ["book", "read", "reading", "study", "literature", "vocabulary", "libro", "lectura"],
  },
  {
    icon: "lucide:utensils",
    label: "Utensils",
    keywords: ["food", "eat", "eating", "restaurant", "dining", "meal", "fork", "knife", "comida", "restaurante"],
  },
  {
    icon: "lucide:coffee",
    label: "Coffee cup",
    keywords: ["coffee", "cafe", "drink", "breakfast", "tea", "morning", "cup", "desayuno", "bebida"],
  },
  {
    icon: "lucide:plane",
    label: "Airplane",
    keywords: ["travel", "flight", "airport", "trip", "vacation", "fly", "viaje", "avion", "aeropuerto"],
  },
  {
    icon: "lucide:map",
    label: "Map",
    keywords: ["travel", "directions", "navigation", "geography", "explore", "route", "mapa", "viaje"],
  },
  {
    icon: "lucide:home",
    label: "Home",
    keywords: ["house", "family", "room", "apartment", "living", "furniture", "casa", "hogar", "familia"],
  },
  {
    icon: "lucide:shopping-bag",
    label: "Shopping bag",
    keywords: ["shopping", "store", "buy", "clothes", "retail", "market", "compras", "tienda"],
  },
  {
    icon: "lucide:music",
    label: "Music notes",
    keywords: ["music", "song", "sing", "audio", "band", "concert", "musica", "cancion"],
  },
  {
    icon: "lucide:film",
    label: "Film strip",
    keywords: ["movie", "movies", "cinema", "video", "watch", "tv", "pelicula", "cine"],
  },
  {
    icon: "lucide:message-circle",
    label: "Speech bubble",
    keywords: ["chat", "talk", "conversation", "speaking", "dialogue", "phrases", "conversacion", "hablar"],
  },
  {
    icon: "lucide:briefcase",
    label: "Briefcase",
    keywords: ["work", "job", "business", "office", "career", "meeting", "trabajo", "oficina", "negocios"],
  },
  {
    icon: "lucide:heart",
    label: "Heart",
    keywords: ["love", "romance", "feelings", "emotions", "like", "amor", "sentimientos"],
  },
  {
    icon: "lucide:globe",
    label: "Globe",
    keywords: ["world", "earth", "country", "countries", "culture", "international", "mundo", "cultura"],
  },
  {
    icon: "lucide:calendar",
    label: "Calendar",
    keywords: ["date", "day", "month", "week", "schedule", "event", "time", "fecha", "calendario"],
  },
  {
    icon: "lucide:graduation-cap",
    label: "Graduation cap",
    keywords: ["school", "university", "college", "study", "learn", "education", "degree", "escuela", "universidad", "educacion"],
  },
  {
    icon: "lucide:cooking-pot",
    label: "Cooking pot",
    keywords: ["cook", "cooking", "kitchen", "recipe", "food", "dinner", "soup", "cocina", "receta"],
  },
  {
    icon: "lucide:sun",
    label: "Sun",
    keywords: ["weather", "summer", "day", "warm", "bright", "sunny", "clima", "verano", "sol"],
  },
  {
    icon: "lucide:train-front",
    label: "Train",
    keywords: ["transit", "subway", "metro", "rail", "commute", "travel", "station", "tren", "transporte"],
  },
  {
    icon: "lucide:camera",
    label: "Camera",
    keywords: ["photo", "photography", "picture", "hobby", "art", "memories", "foto", "camara"],
  },
  {
    icon: "lucide:sparkles",
    label: "Sparkles",
    keywords: ["magic", "new", "special", "idioms", "expressions", "favorite", "expresiones"],
  },
  {
    icon: "lucide:trees",
    label: "Trees",
    keywords: ["nature", "forest", "park", "outdoors", "wood", "environment", "naturaleza", "bosque", "arboles"],
  },
  {
    icon: "lucide:dumbbell",
    label: "Dumbbell",
    keywords: ["fitness", "gym", "exercise", "workout", "sport", "sports", "deporte", "ejercicio"],
  },
  {
    icon: "lucide:palette",
    label: "Artist palette",
    keywords: ["art", "paint", "painting", "color", "colors", "drawing", "design", "arte", "colores"],
  },
  {
    icon: "lucide:heart-pulse",
    label: "Health pulse",
    keywords: ["health", "medical", "hospital", "body", "wellness", "doctor", "salud", "cuerpo"],
  },
  {
    icon: "lucide:building-2",
    label: "City buildings",
    keywords: ["city", "town", "urban", "office", "architecture", "places", "ciudad", "edificios"],
  },
  {
    icon: "lucide:waves",
    label: "Ocean waves",
    keywords: ["ocean", "sea", "beach", "water", "swim", "summer", "mar", "playa", "agua"],
  },
  {
    icon: "lucide:mountain",
    label: "Mountain",
    keywords: ["hiking", "nature", "outdoors", "hill", "adventure", "landscape", "montana", "naturaleza"],
  },
  {
    icon: "lucide:book-marked",
    label: "Bookmarked book",
    keywords: ["grammar", "reference", "dictionary", "study", "notes", "reading", "gramatica", "diccionario"],
  },
  {
    icon: "lucide:pen-line",
    label: "Writing pen",
    keywords: ["write", "writing", "notes", "journal", "essay", "verb", "escribir", "escritura"],
  },
  {
    icon: "lucide:headphones",
    label: "Headphones",
    keywords: ["listen", "listening", "audio", "podcast", "music", "pronunciation", "escuchar", "audio"],
  },
  {
    icon: "lucide:theater",
    label: "Theater masks",
    keywords: ["drama", "acting", "stage", "culture", "arts", "performance", "teatro", "cultura"],
  },
  {
    icon: "lucide:wine",
    label: "Wine glass",
    keywords: ["drink", "drinks", "bar", "dinner", "party", "celebration", "beverage", "vino", "bebida"],
  },
  {
    icon: "lucide:store",
    label: "Market storefront",
    keywords: ["market", "shop", "grocery", "store", "errands", "local", "mercado", "tienda"],
  },
  {
    icon: "lucide:shirt",
    label: "Shirt",
    keywords: ["clothes", "clothing", "fashion", "wear", "apparel", "outfit", "ropa", "vestimenta"],
  },
  {
    icon: "lucide:paw-print",
    label: "Paw print",
    keywords: ["pet", "pets", "animal", "animals", "dog", "cat", "paw", "mascota", "animales"],
  },
  {
    icon: "lucide:wallet",
    label: "Wallet",
    keywords: ["money", "finance", "cash", "pay", "bank", "budget", "dinero", "finanzas"],
  },
  {
    icon: "lucide:newspaper",
    label: "Newspaper",
    keywords: ["news", "media", "article", "current", "events", "press", "noticias", "prensa"],
  },
  {
    icon: "lucide:laptop",
    label: "Laptop",
    keywords: ["computer", "tech", "technology", "work", "internet", "remote", "computadora", "tecnologia"],
  },
  {
    icon: "lucide:clock",
    label: "Clock",
    keywords: ["time", "hour", "hours", "minute", "schedule", "routine", "daily", "tiempo", "hora"],
  },
  {
    icon: "lucide:compass",
    label: "Compass",
    keywords: ["direction", "directions", "travel", "explore", "adventure", "navigate", "brujula", "direcciones"],
  },
  {
    icon: "lucide:bike",
    label: "Bicycle",
    keywords: ["bike", "cycling", "sport", "ride", "transport", "commute", "bicicleta", "deporte"],
  },
  {
    icon: "lucide:flower-2",
    label: "Flower",
    keywords: ["plant", "plants", "garden", "spring", "nature", "botany", "flor", "jardin", "primavera"],
  },
  {
    icon: "lucide:gift",
    label: "Gift box",
    keywords: ["gift", "present", "birthday", "holiday", "celebration", "party", "regalo", "cumpleanos"],
  },
  {
    icon: "lucide:flame",
    label: "Flame",
    keywords: ["fire", "hot", "spicy", "cooking", "streak", "energy", "fuego", "picante"],
  },
];

export const EXTRA_CATALOG_ICONS: readonly CatalogIconOption[] = [
  // Study & library
  {
    icon: "lucide:library",
    label: "Library",
    keywords: [
      "vocabulary",
      "library",
      "deck",
      "bookshelf",
      "books",
      "study",
      "collection",
      "vocabulario",
      "biblioteca",
    ],
  },

  // Pets & animals
  {
    icon: "lucide:dog",
    label: "Dog",
    keywords: ["pet", "pets", "puppy", "animal", "animals", "perro", "mascota"],
  },
  {
    icon: "lucide:cat",
    label: "Cat",
    keywords: ["pet", "pets", "kitten", "animal", "animals", "gato", "mascota"],
  },
  {
    icon: "lucide:bird",
    label: "Bird",
    keywords: ["pet", "pets", "animal", "animals", "nature", "pájaro", "ave"],
  },
  {
    icon: "lucide:fish",
    label: "Fish",
    keywords: ["pet", "pets", "animal", "animals", "ocean", "food", "pez", "pescado"],
  },
  {
    icon: "lucide:rabbit",
    label: "Rabbit",
    keywords: ["pet", "pets", "bunny", "animal", "animals", "conejo"],
  },
  {
    icon: "lucide:turtle",
    label: "Turtle",
    keywords: ["pet", "pets", "animal", "animals", "reptile", "tortuga"],
  },
  {
    icon: "lucide:bone",
    label: "Dog bone",
    keywords: ["pet", "dog", "animal", "hueso"],
  },
  {
    icon: "lucide:panda",
    label: "Panda",
    keywords: ["animal", "animals", "wildlife", "zoo", "bear"],
  },
  {
    icon: "lucide:squirrel",
    label: "Squirrel",
    keywords: ["animal", "animals", "nature", "forest", "ardilla"],
  },
  {
    icon: "lucide:bug",
    label: "Insect",
    keywords: ["bug", "animal", "animals", "nature", "insecto"],
  },

  // Food & drink
  {
    icon: "lucide:apple",
    label: "Apple",
    keywords: ["fruit", "food", "snack", "healthy", "grocery", "manzana", "fruta"],
  },
  {
    icon: "lucide:pizza",
    label: "Pizza",
    keywords: ["food", "dinner", "restaurant", "italian", "fast food", "comida"],
  },
  {
    icon: "lucide:cake",
    label: "Cake",
    keywords: ["dessert", "bakery", "birthday", "sweet", "food", "pastel", "postre"],
  },
  {
    icon: "lucide:soup",
    label: "Soup",
    keywords: ["food", "meal", "lunch", "dinner", "warm", "bowl", "sopa", "comida"],
  },
  {
    icon: "lucide:carrot",
    label: "Carrot",
    keywords: ["vegetable", "vegetables", "food", "cooking", "healthy", "zanahoria", "verdura"],
  },
  {
    icon: "lucide:cup-soda",
    label: "Cold drink",
    keywords: ["drink", "soda", "beverage", "juice", "restaurant", "refresco", "bebida"],
  },
  {
    icon: "lucide:ice-cream-cone",
    label: "Ice cream",
    keywords: ["dessert", "sweet", "summer", "snack", "food", "helado", "postre"],
  },

  // Travel, airport, places & transit
  {
    icon: "lucide:plane-takeoff",
    label: "Plane takeoff",
    keywords: ["airport", "travel", "flight", "departure", "takeoff", "plane", "aeropuerto", "viaje", "vuelo"],
  },
  {
    icon: "lucide:plane-landing",
    label: "Plane landing",
    keywords: ["airport", "travel", "flight", "arrival", "landing", "plane", "aeropuerto", "viaje", "vuelo"],
  },
  {
    icon: "lucide:tickets-plane",
    label: "Plane tickets",
    keywords: ["airport", "travel", "flight", "boarding", "ticket", "tickets", "aeropuerto", "viaje", "vuelo", "boleto"],
  },
  {
    icon: "lucide:tower-control",
    label: "Control tower",
    keywords: ["airport", "travel", "flight", "aviation", "tower", "aeropuerto", "viaje", "vuelo", "torre"],
  },
  {
    icon: "lucide:baggage-claim",
    label: "Baggage claim",
    keywords: ["airport", "travel", "baggage", "luggage", "suitcase", "claim", "aeropuerto", "viaje", "equipaje", "maleta"],
  },
  {
    icon: "lucide:tickets",
    label: "Tickets",
    keywords: ["tickets", "ticket", "travel", "event", "concert", "pass", "viaje", "boletos", "entradas"],
  },
  {
    icon: "lucide:map-pin",
    label: "Map pin",
    keywords: ["map", "pin", "location", "place", "directions", "travel", "navigation", "mapa", "ubicacion", "viaje"],
  },
  {
    icon: "lucide:backpack",
    label: "Backpack",
    keywords: ["backpack", "bag", "travel", "hiking", "school", "trip", "luggage", "mochila", "viaje", "equipaje"],
  },
  {
    icon: "lucide:route",
    label: "Route",
    keywords: ["route", "directions", "path", "trip", "road", "travel", "navigation", "ruta", "camino", "viaje"],
  },
  {
    icon: "lucide:navigation",
    label: "Navigation",
    keywords: ["navigation", "directions", "compass", "gps", "map", "travel", "navegacion", "direcciones", "viaje"],
  },
  {
    icon: "lucide:car",
    label: "Car",
    keywords: ["drive", "driving", "auto", "vehicle", "road", "travel", "coche", "carro", "transporte"],
  },
  {
    icon: "lucide:bus",
    label: "Bus",
    keywords: ["transit", "public", "transport", "commute", "travel", "autobus", "transporte"],
  },
  {
    icon: "lucide:ship",
    label: "Ship",
    keywords: ["boat", "cruise", "sea", "ocean", "travel", "ferry", "barco", "viaje"],
  },
  {
    icon: "lucide:luggage",
    label: "Luggage",
    keywords: ["suitcase", "baggage", "travel", "airport", "vacation", "equipaje", "maleta", "viaje", "aeropuerto", "vuelo"],
  },
  {
    icon: "lucide:tent",
    label: "Tent",
    keywords: ["camping", "outdoors", "nature", "adventure", "travel", "campamento"],
  },
  {
    icon: "lucide:landmark",
    label: "Landmark",
    keywords: ["museum", "monument", "history", "tourism", "building", "bank", "museo", "historia"],
  },
  {
    icon: "lucide:bed",
    label: "Bed",
    keywords: ["hotel", "sleep", "bedroom", "room", "rest", "accommodation", "cama", "habitacion", "hotel"],
  },
  {
    icon: "lucide:ticket",
    label: "Ticket",
    keywords: ["event", "concert", "cinema", "flight", "travel", "pass", "boleto", "entrada"],
  },

  // People, family & daily life
  {
    icon: "lucide:users",
    label: "People",
    keywords: ["family", "friends", "group", "community", "social", "personas", "familia", "amigos"],
  },
  {
    icon: "lucide:baby",
    label: "Baby",
    keywords: ["child", "family", "infant", "kid", "parenting", "bebe", "familia"],
  },
  {
    icon: "lucide:stethoscope",
    label: "Doctor",
    keywords: ["medical", "clinic", "hospital", "health", "checkup", "medico", "doctor", "salud"],
  },
  {
    icon: "lucide:pill",
    label: "Medicine",
    keywords: ["pharmacy", "health", "drugstore", "medical", "medicina", "farmacia"],
  },
  {
    icon: "lucide:school",
    label: "School",
    keywords: ["classroom", "class", "student", "teacher", "education", "escuela", "clase"],
  },
  {
    icon: "lucide:shopping-cart",
    label: "Shopping cart",
    keywords: ["supermarket", "groceries", "shopping", "store", "buy", "supermercado", "compras"],
  },
  {
    icon: "lucide:credit-card",
    label: "Credit card",
    keywords: ["payment", "money", "bank", "shopping", "checkout", "tarjeta", "pago"],
  },
  {
    icon: "lucide:hammer",
    label: "Tools",
    keywords: ["diy", "repair", "construction", "fix", "work", "herramientas"],
  },
  {
    icon: "lucide:key",
    label: "Key",
    keywords: ["house", "hotel", "lock", "door", "security", "access", "llave"],
  },

  // Weather, nature & hobbies
  {
    icon: "lucide:cloud-rain",
    label: "Rain cloud",
    keywords: ["weather", "rain", "storm", "forecast", "climate", "lluvia", "clima"],
  },
  {
    icon: "lucide:snowflake",
    label: "Snowflake",
    keywords: ["winter", "snow", "cold", "weather", "ice", "invierno", "nieve", "frio"],
  },
  {
    icon: "lucide:umbrella",
    label: "Umbrella",
    keywords: ["rain", "weather", "protection", "storm", "paraguas", "lluvia"],
  },
  {
    icon: "lucide:moon",
    label: "Moon",
    keywords: ["night", "evening", "sleep", "sky", "space", "noche", "luna"],
  },
  {
    icon: "lucide:guitar",
    label: "Guitar",
    keywords: ["music", "instrument", "band", "play", "hobby", "guitarra", "musica"],
  },
  {
    icon: "lucide:gamepad-2",
    label: "Video games",
    keywords: ["gaming", "game", "games", "play", "hobby", "fun", "videojuegos", "juegos"],
  },
  {
    icon: "lucide:trophy",
    label: "Trophy",
    keywords: ["sports", "win", "award", "competition", "goal", "premio", "deportes"],
  },
  {
    icon: "lucide:rocket",
    label: "Rocket",
    keywords: ["space", "science", "launch", "future", "fast", "cohete", "espacio", "ciencia"],
  },
  {
    icon: "lucide:languages",
    label: "Languages",
    keywords: ["translate", "translation", "bilingual", "vocabulary", "idiomas", "traduccion"],
  },
  {
    icon: "lucide:tv",
    label: "Television",
    keywords: ["media", "shows", "series", "watch", "living room", "televisor", "television"],
  },
  {
    icon: "lucide:smartphone",
    label: "Smartphone",
    keywords: ["phone", "mobile", "call", "text", "app", "tech", "telefono", "celular"],
  },
];

export const ALL_CATALOG_ICONS: readonly CatalogIconOption[] = [
  ...CURATED_CATALOG_ICONS,
  ...EXTRA_CATALOG_ICONS,
];

const CONNECTOR_STOP_WORDS = new Set([
  "and",
  "or",
  "the",
  "for",
  "of",
  "with",
  "y",
  "de",
  "del",
  "la",
  "el",
  "con",
]);

function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[&,/;:()]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function extractIconSlug(icon: PermissiveIconName): string {
  const colonIndex = icon.indexOf(":");
  return colonIndex >= 0 ? icon.slice(colonIndex + 1) : icon;
}

function scoreTokenMatch(
  normalizedLabel: string,
  normalizedKeywords: readonly string[],
  normalizedSlug: string,
  token: string,
): number {
  if (normalizedLabel === token) return 6;
  if (normalizedLabel.startsWith(token)) return 5;
  if (normalizedKeywords.some((keyword) => keyword === token)) return 4;
  if (normalizedKeywords.some((keyword) => keyword.startsWith(token))) return 3;
  if (normalizedSlug === token || normalizedSlug.startsWith(token)) return 2;
  if (
    normalizedLabel.includes(token) ||
    normalizedKeywords.some((keyword) => keyword.includes(token)) ||
    normalizedSlug.includes(token)
  ) {
    return 1;
  }
  return 0;
}

/**
 * Search curated and extra catalog icons by diacritic-folded keyword, label, or slug.
 */
export function searchCatalogIcons(query: string): readonly CatalogIconOption[] {
  const normalizedQuery = normalizeSearchText(query);
  if (normalizedQuery.length === 0) {
    return CURATED_CATALOG_ICONS;
  }

  const rawTokens = normalizedQuery.split(/\s+/).filter(Boolean);
  if (rawTokens.length === 0) {
    return CURATED_CATALOG_ICONS;
  }

  const meaningfulTokens = rawTokens.filter((token) => !CONNECTOR_STOP_WORDS.has(token));
  const tokens = meaningfulTokens.length > 0 ? meaningfulTokens : rawTokens;
  const joinedTokens = tokens.join(" ");

  const scoredMatches: Array<{ readonly option: CatalogIconOption; readonly score: number }> = [];

  for (const option of ALL_CATALOG_ICONS) {
    const normalizedLabel = normalizeSearchText(option.label);
    const normalizedSlug = normalizeSearchText(extractIconSlug(option.icon));
    const normalizedKeywords = option.keywords.map(normalizeSearchText);

    let totalScore = 0;
    let allMatched = true;

    for (const token of tokens) {
      const tokenScore = scoreTokenMatch(normalizedLabel, normalizedKeywords, normalizedSlug, token);
      if (tokenScore === 0) {
        allMatched = false;
        break;
      }
      totalScore += tokenScore;
    }

    if (!allMatched) continue;

    if (normalizedLabel === normalizedQuery || normalizedLabel === joinedTokens) {
      totalScore += 10;
    } else if (
      normalizedLabel.startsWith(normalizedQuery) ||
      normalizedLabel.startsWith(joinedTokens)
    ) {
      totalScore += 5;
    }

    scoredMatches.push({ option, score: totalScore });
  }

  scoredMatches.sort((a, b) => b.score - a.score);
  return scoredMatches.map((entry) => entry.option);
}

/**
 * Look up a catalog icon option from the full catalog by icon name.
 */
export function findCatalogIconOption(icon: string): CatalogIconOption | undefined {
  return ALL_CATALOG_ICONS.find((option) => option.icon === icon);
}

/**
 * Format a custom allowlisted icon name into a human-readable label without exposing its pack prefix.
 */
export function formatCustomIconLabel(icon: PermissiveIconName): string {
  const slug = extractIconSlug(icon);
  const spaced = slug.replace(/-/g, " ").trim();
  if (spaced.length === 0) {
    return "Custom icon";
  }
  return `${spaced.charAt(0).toUpperCase()}${spaced.slice(1)}`;
}
