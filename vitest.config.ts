import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
 
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    // The new app in web/ has its own Vitest setup.
    exclude: [...configDefaults.exclude, 'web/**'],
  },
})
