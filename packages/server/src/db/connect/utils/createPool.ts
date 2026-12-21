import mysql2 from 'mysql2/promise'

/**
 * 创建连接池
 * @param op 连接池选项
 * @returns 连接池
 */
export function createPool(op: mysql2.PoolOptions) {
	return mysql2.createPool({
		charset: 'utf8mb4',
		multipleStatements: true,
		waitForConnections: true,
		connectionLimit: 10,
		queueLimit: 0,
		enableKeepAlive: true,
		keepAliveInitialDelay: 0,
		maxIdle: 10,
		idleTimeout: 0,
		allowPublicKeyRetrieval: true,
		...op
	})
}
