// @vitest-environment jsdom
import React from 'react';
import {cleanup,render,waitFor} from '@testing-library/react';
import {afterEach,describe,expect,it,vi} from 'vitest';

vi.mock('../../src/identity/session-client.js',()=>({
  createSessionClient:()=>({
    session:vi.fn(async()=>({email:'cliente@example.invalid'})),
    memberships:vi.fn(async()=>[]),
  }),
}));

import {IdentityApp} from '../../src/identity/IdentityApp.jsx';

afterEach(()=>{cleanup();window.history.replaceState({},'', '/');});

describe('F02.5 retorno al formulario tras autenticación',()=>{
  it('entra directo a la ruta interna autorizada',async()=>{
    window.history.replaceState({},'', '/identity?return=%2Ffarmacias%2Fsolicitar');
    const onRedirect=vi.fn();
    render(<IdentityApp onRedirect={onRedirect}/>);
    await waitFor(()=>expect(onRedirect).toHaveBeenCalledWith('/farmacias/solicitar'));
  });
  it('ignora una URL externa manipulada',async()=>{
    window.history.replaceState({},'', '/identity?return=https%3A%2F%2Fexample.invalid');
    const onRedirect=vi.fn();
    render(<IdentityApp onRedirect={onRedirect}/>);
    await waitFor(()=>expect(onRedirect).toHaveBeenCalled());
    expect(onRedirect.mock.calls).toEqual([['/mi-perfil']]);
  });
});
