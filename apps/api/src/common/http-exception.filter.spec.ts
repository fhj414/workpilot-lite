import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { createErrorResponse } from './http-exception.filter.js';

const timestamp = '2026-12-03T10:00:00.000Z';

describe('createErrorResponse', () => {
  it('normalizes a known HTTP exception', () => {
    expect(
      createErrorResponse(new BadRequestException('Invalid input'), '/api/v1/example', timestamp),
    ).toEqual({
      statusCode: 400,
      code: 'BAD_REQUEST',
      message: 'Invalid input',
      path: '/api/v1/example',
      timestamp,
    });
  });

  it('does not expose unexpected internal error details', () => {
    expect(createErrorResponse(new Error('database password leaked'), '/api/v1/health', timestamp)).toEqual(
      {
        statusCode: 500,
        code: 'INTERNAL_SERVER_ERROR',
        message: '服务器内部错误',
        path: '/api/v1/health',
        timestamp,
      },
    );
  });
});
