/**
 * Minimal starter skeleton in the flat vocabulary JSON format.
 */
export const VOCABULARY_TEMPLATE_JSON = JSON.stringify(
  {
    title: "My Vocabulary Set",
    language: "es",
    cefr_level: "A1",
    visual_icon: "lucide:library",
    items: [
      {
        term: "el ejemplo",
        part_of_speech: "noun",
        senses: [
          {
            context_tag: "general",
            translation: "example",
            definition: "A thing characteristic of its kind or illustrating a general rule.",
            frequency: "standard",
            visual_icon: "lucide:book-open",
            seed_examples: [
              {
                target: "Este es un buen ejemplo.",
                english: "This is a good example.",
              },
            ],
          },
        ],
      },
    ],
  },
  null,
  2,
);

/**
 * Realistic example resource in the flat vocabulary JSON format ("Coffee Shop Essentials").
 */
export const VOCABULARY_EXAMPLE_JSON = JSON.stringify(
  {
    title: "Coffee Shop Essentials",
    language: "es",
    cefr_level: "A1",
    visual_icon: "lucide:coffee",
    items: [
      {
        term: "el café",
        part_of_speech: "noun",
        senses: [
          {
            context_tag: "beverage",
            translation: "coffee",
            definition: "A hot brewed drink made from roasted coffee beans.",
            frequency: "common",
            visual_icon: "lucide:coffee",
            seed_examples: [
              {
                target: "Quiero un café con leche, por favor.",
                english: "I would like a coffee with milk, please.",
              },
            ],
          },
          {
            context_tag: "place",
            translation: "café",
            definition: "A small shop or restaurant serving coffee and light refreshments.",
            frequency: "standard",
            visual_icon: "lucide:utensils",
            seed_examples: [
              {
                target: "Nos vemos en el café de la esquina.",
                english: "See you at the café on the corner.",
              },
            ],
          },
        ],
      },
      {
        term: "pedir",
        part_of_speech: "verb",
        senses: [
          {
            context_tag: "restaurant",
            translation: "to order",
            definition: "To ask for food or drinks in a café or restaurant.",
            frequency: "common",
            visual_icon: "lucide:utensils",
            seed_examples: [
              {
                target: "¿Puedo pedir la carta?",
                english: "May I order from the menu?",
              },
            ],
          },
        ],
      },
      {
        term: "la taza",
        part_of_speech: "noun",
        senses: [
          {
            context_tag: "dining",
            translation: "cup / mug",
            definition: "A small open container with a handle used for drinking hot beverages.",
            frequency: "common",
            visual_icon: "lucide:cup-soda",
            seed_examples: [
              {
                target: "Una taza grande de té verde.",
                english: "A large cup of green tea.",
              },
            ],
          },
        ],
      },
      {
        term: "la cuenta",
        part_of_speech: "noun",
        senses: [
          {
            context_tag: "payment",
            translation: "the check / bill",
            definition: "The statement of money owed for food and drinks.",
            frequency: "common",
            visual_icon: "lucide:wallet",
            seed_examples: [
              {
                target: "Disculpe, ¿nos trae la cuenta?",
                english: "Excuse me, could you bring us the check?",
              },
            ],
          },
        ],
      },
    ],
  },
  null,
  2,
);
