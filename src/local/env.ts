import dotenv from 'dotenv';

dotenv.config({ quiet: true });

export type GarminCredentials = {
  email: string;
  password: string;
};

export type OpenAISettings = {
  apiKey: string;
  model: string;
  reasoningEffort?: string;
};

export function getGarminCredentials(): GarminCredentials {
  const email = process.env.GARMIN_EMAIL;
  const password = process.env.GARMIN_PASSWORD;

  if (!email || !password) {
    throw new Error(
      'Missing GARMIN_EMAIL or GARMIN_PASSWORD. Copy .env.example to .env and fill them locally.',
    );
  }

  return { email, password };
}

export function getOpenAISettings(): OpenAISettings {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error('Missing OPENAI_API_KEY. Add it to .env before running npm run summarize.');
  }

  return {
    apiKey,
    model: process.env.OPENAI_MODEL ?? 'gpt-5.5',
    reasoningEffort: process.env.OPENAI_REASONING_EFFORT,
  };
}
