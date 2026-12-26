/*
 * The router loads each screen on demand: a test that renders it imports them all up front, so that reading and
 * transforming a screen's file counts in the file's import, not in the wait of the test that first opens it.
 */
import.meta.glob(['../**/*.tsx', '!../**/*.test.tsx', '!../main.tsx', '!../test/**'], { eager: true });
