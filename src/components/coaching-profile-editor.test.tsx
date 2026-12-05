import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {it,expect,vi,afterEach} from 'vitest';
import {CoachingProfileEditor} from './coaching-profile-editor';
import {emptyCoachingProfile} from '@/lib/coaching-profile';
const refresh=vi.hoisted(()=>vi.fn());
vi.mock("next/navigation",()=>({useRouter:()=>({refresh})}));
afterEach(()=>vi.unstubAllGlobals());
it('loads an existing profile and saves admin notes with the optimistic timestamp',async()=>{
 const stamp='2026-12-05T10:00:00.000Z';const fetcher=vi.fn().mockResolvedValueOnce({ok:true,json:async()=>({value:emptyCoachingProfile,updatedAt:stamp})}).mockResolvedValueOnce({ok:true,json:async()=>({updatedAt:stamp,readiness:{readyForGeneration:false,requiredMissing:['Experience level']}})});vi.stubGlobal('fetch',fetcher);
 render(<CoachingProfileEditor userId="trainee" equipment={[]} exercises={[]}/>);
 const notes=await screen.findByLabelText('Administrator coaching notes');fireEvent.change(notes,{target:{value:'Preserve successful training volume'}});fireEvent.click(screen.getByRole('button',{name:'Save coaching profile'}));
 await waitFor(()=>expect(screen.getByRole('status')).toHaveTextContent('Experience level'));
 expect(refresh).toHaveBeenCalledOnce();
 expect(JSON.parse(fetcher.mock.calls[1][1].body)).toMatchObject({updatedAt:stamp,profile:{adminCoachingNotes:'Preserve successful training volume'}});
});
