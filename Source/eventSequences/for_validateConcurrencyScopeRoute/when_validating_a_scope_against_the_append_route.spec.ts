// Copyright (c) Cratis. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for full license information.

import 'reflect-metadata';
import { chai, describe, it } from 'vitest';
import type { EventSourceDefinition } from '../../eventSources/EventSourceDefinition.js';
import { eventSource, eventStream } from '../../eventSources/eventSource.js';
import type { IEventSources } from '../../eventSources/IEventSources.js';
import { ResolvedEventRouting } from '../../eventSources/ResolvedEventRouting.js';
import { ConcurrencyScopeBuilder, copyConcurrencyScope } from '../ConcurrencyScopeBuilder.js';
import { ConcurrencyScopeStreamDoesNotMatchAppend } from '../ConcurrencyScopeStreamDoesNotMatchAppend.js';
import { validateConcurrencyScopeRoute, validateConcurrencyScopeRoutes } from '../validateConcurrencyScopeRoute.js';

chai.should();

@eventSource({ name: 'RouteOrder' })
@eventStream('Items')
@eventStream('Payment')
class RouteOrder {}

@eventSource({ name: 'RouteInvoice' })
@eventStream('Payment')
class RouteInvoice {}

const definitionOf = (type: Function, name: string): EventSourceDefinition => ({
    type: type as never, name, description: '', concurrency: 0,
    streams: [{ name: 'Items' }, { name: 'Payment' }] as never
});
const eventSources = {
    getFor: (type: Function) => type === RouteOrder ? definitionOf(RouteOrder, 'RouteOrder') : definitionOf(RouteInvoice, 'RouteInvoice')
} as unknown as IEventSources;
const routeTo = (type: Function, stream?: string) => ResolvedEventRouting.resolve(eventSources, type as never, stream);

describe('when validating a scope against the append route', () => {
    const itemsScope = new ConcurrencyScopeBuilder().forEventSource(RouteOrder, 'Items').build();

    it('should refuse an append to another stream of the same definition', () => {
        (() => validateConcurrencyScopeRoute(itemsScope, routeTo(RouteOrder, 'Payment'))).should.throw(ConcurrencyScopeStreamDoesNotMatchAppend);
    });

    it('should refuse it in a batch before anything is sent', () => {
        (() => validateConcurrencyScopeRoutes(new Map([['order-1', itemsScope]]), [{ eventSourceId: 'order-1' }], [routeTo(RouteOrder, 'Payment')]))
            .should.throw(ConcurrencyScopeStreamDoesNotMatchAppend);
    });

    it('should refuse it through a copy of the scope', () => {
        (() => validateConcurrencyScopeRoute(copyConcurrencyScope(itemsScope), routeTo(RouteOrder, 'Payment'))).should.throw(ConcurrencyScopeStreamDoesNotMatchAppend);
    });

    it('should refuse it through a spread copy of the scope', () => {
        (() => validateConcurrencyScopeRoute({ ...itemsScope, eventStreamId: 'copy' }, routeTo(RouteOrder, 'Payment')))
            .should.throw(ConcurrencyScopeStreamDoesNotMatchAppend);
    });

    it('should accept a spread copy narrowed to the appended stream', () => {
        (() => validateConcurrencyScopeRoute({ ...itemsScope, eventStreamType: 'Payment' }, routeTo(RouteOrder, 'Payment'))).should.not.throw();
    });

    it('should treat the All stream as no stream', () => {
        const all = new ConcurrencyScopeBuilder().forEventSource(RouteOrder).withEventStreamType('All').build();
        (() => validateConcurrencyScopeRoute(all, routeTo(RouteOrder, 'Payment'))).should.not.throw();
    });

    it('should accept an append to the same stream', () => {
        (() => validateConcurrencyScopeRoute(itemsScope, routeTo(RouteOrder, 'Items'))).should.not.throw();
    });

    it('should leave an append routed through another definition independent', () => {
        (() => validateConcurrencyScopeRoute(itemsScope, routeTo(RouteInvoice, 'Payment'))).should.not.throw();
    });

    it('should leave a scope built without the definition independent', () => {
        const independent = new ConcurrencyScopeBuilder().withEventSourceType('RouteOrder').withEventStreamType('Items').build();
        (() => validateConcurrencyScopeRoute(independent, routeTo(RouteOrder, 'Payment'))).should.not.throw();
    });
});
