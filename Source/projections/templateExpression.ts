// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import { eventContextPropertyExpression } from './eventContextPropertyExpression.js';

const delimiter = '`';
const contextPrefix = '$eventContext(';
const valueHoles = new Set([
    '$eventSourceId', '$causedBy', '$causedBy(subject)', '$causedBy(name)', '$causedBy(userName)', '$null',
    'true', 'false', 'True', 'False'
]);
const derivedContentFunctions = new Set(['Week', 'WeekYear']);

/**
 * Renders the kernel's backtick-delimited template expression from text and event-value interpolations.
 * @param template - Template text without the outer backticks.
 * @returns The stored property mapping expression.
 */
export function templateExpression(template: string): string {
    if (typeof template !== 'string') {
        throw new TypeError('A projection template must be a string.');
    }
    if (template.includes(delimiter)) {
        throw new SyntaxError('Backticks are not allowed inside a projection template.');
    }

    const parts = [delimiter];
    let offset = 0;
    for (let open = template.indexOf('${'); open !== -1; open = template.indexOf('${', offset)) {
        const close = holeEnd(template, open + 2);
        parts.push(template.slice(offset, open), '${', renderHole(template.slice(open + 2, close).trim()), '}');
        offset = close + 1;
    }
    parts.push(template.slice(offset));
    if (offset === 0) {
        // The kernel detects a template by its delimiters and at least one interpolation.
        parts.push('${""}');
    }
    parts.push(delimiter);
    return parts.join('');
}

function holeEnd(template: string, start: number): number {
    const tokens = /"|\}|\$\{/g;
    tokens.lastIndex = start;
    let quoted = false;
    for (let token = tokens.exec(template); token; token = tokens.exec(template)) {
        switch (token[0]) {
            case '"':
                quoted = !quoted;
                break;
            case '}':
                if (!quoted) return token.index;
                break;
            case '${':
                throw new SyntaxError('Nested projection template interpolations are not supported.');
        }
    }
    throw new SyntaxError('A projection template interpolation is unterminated.');
}

function renderHole(hole: string): string {
    if (hole.startsWith(contextPrefix) && hole.endsWith(')')) {
        return eventContextPropertyExpression(hole.slice(contextPrefix.length, -1));
    }
    if (valueHoles.has(hole) || isLiteral(hole)) {
        return hole;
    }
    if (hole === '' || hole.startsWith('$')) {
        throw new SyntaxError('Unsupported projection template interpolation.');
    }
    // Event content already uses the TypeScript wire names. Render derived calls in their
    // stored form (without parentheses) and keep array property segments as bracketed names.
    return hole.split('.').map(renderContentSegment).join('.');
}

function isLiteral(hole: string): boolean {
    return (hole.length >= 2 && hole.startsWith('"') && hole.endsWith('"')) ||
        (hole.startsWith('$value(') && hole.endsWith(')')) ||
        (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(hole) && Number.isFinite(Number(hole)));
}

function renderContentSegment(segment: string, index: number): string {
    const array = /\[([\p{L}\p{M}\p{Nd}\p{Pc}-]*)\]/u.exec(segment);
    if (array) {
        return `[${array[1]}]`;
    }
    if (!segment.endsWith('()')) {
        return segment;
    }
    const name = segment.slice(0, -2);
    if (index > 0 && !derivedContentFunctions.has(name)) {
        throw new SyntaxError('Unknown derived property function in projection template.');
    }
    return name;
}
