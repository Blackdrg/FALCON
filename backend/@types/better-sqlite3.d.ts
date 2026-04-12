declare module 'better-sqlite3' {
	class Database {
		constructor(filename: string, options?: any);
		prepare(sql: string): any;
		exec(sql: string): void;
		// Add other methods as needed for type safety
	}
	export = Database;
}
