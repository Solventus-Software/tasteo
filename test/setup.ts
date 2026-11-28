import '@testing-library/jest-dom';
import { vi } from 'vitest';

// Set NODE_ENV to 'test'
(process.env as { NODE_ENV: string }).NODE_ENV = 'test';

// Mock ResizeObserver (not available in jsdom)
class ResizeObserverMock {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
}
global.ResizeObserver = ResizeObserverMock;

// Mock environment variables for testing
// IMPORTANT: These are FAKE values that will never work against real services
// Tests should MOCK all external API calls anyway
process.env.STRIPE_SECRET_KEY = 'sk_test_mock_fake_key_for_testing_only';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_mock_fake_webhook_secret_for_testing';
process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY = 'pk_test_mock_fake_publishable_key_for_testing';
process.env.NEXT_PUBLIC_CONVEX_URL = 'https://mock-test-convex.convex.cloud';

// Mock Next.js router
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
  }),
  usePathname: () => '/test',
  useSearchParams: () => new URLSearchParams(),
}));

// Suppress console errors/warnings in tests unless explicitly testing them
global.console = {
  ...console,
  error: vi.fn(),
  warn: vi.fn(),
};
