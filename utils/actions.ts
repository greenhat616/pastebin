import { ResponseCode } from '@/enums/response'
import { cookies } from 'next/headers'
import { ZodError } from 'zod'

export interface State<T, E> {
  error?: string
  issues?: ZodError['issues'] // Validation issues
  status: ResponseCode
  data?: E
  ts: number
  _phantom?: T
}

export type ActionReturn<T, E> = State<T, E>

export type BaseOptions = {
  cookiesJar?: Map<string, string>
}

async function setCookies(cookiesJar: Map<string, string>) {
  const cookies_jar = await cookies()
  for (const [key, value] of cookiesJar) {
    cookies_jar.set(key, value)
  }
}

export async function ok<T, E extends object>(
  data?: E,
  options: BaseOptions = {}
): Promise<ActionReturn<T, E>> {
  if (options.cookiesJar) {
    await setCookies(options.cookiesJar)
  }
  return {
    status: ResponseCode.OK,
    ts: Date.now(),
    data
  }
}

type NOkProps<T, E> = {
  error?: string
  issues?: ZodError['issues'] // Validation issues
  data?: E
  _phantom?: T
}

export async function nok<T, E extends object>(
  status: ResponseCode,
  args: NOkProps<T, E> = {},
  options: BaseOptions = {}
): Promise<ActionReturn<T, E>> {
  if (options.cookiesJar) {
    await setCookies(options.cookiesJar)
  }
  return {
    status,
    ...args,
    ts: Date.now()
  }
}
