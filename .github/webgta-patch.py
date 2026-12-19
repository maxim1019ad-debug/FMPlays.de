p='src/webgta/police/PoliceSystem.ts'
s=open(p).read()
a='  private time = 0;\n'
assert s.count(a)==1
add='''  private time = 0;
  private storyWorld = false;

  setStoryWorld(on: boolean): void {
    this.storyWorld = on;
    if (on) {
      this.wantedSystem.load({ heat: 0, cooldownAt: 0 });
    }
  }
'''
s=s.replace(a,add,1)
b='  reportCrime(kind: CrimeKind, amount?: number): void {\n    if (this.disposed) return;\n'
assert s.count(b)==1
s=s.replace(b,'  reportCrime(kind: CrimeKind, amount?: number): void {\n    if (this.disposed || this.storyWorld) return;\n',1)
c='    this.time += step;\n    this.refreshPose();\n'
assert s.count(c)==1
rep='''    this.time += step;
    if (this.storyWorld) {
      this.wantedSystem.load({ heat: 0, cooldownAt: 0 });
    }
    this.refreshPose();
'''
s=s.replace(c,rep,1)
open(p,'w').write(s)
p='src/webgta/main.ts'
s=open(p).read()
d='      story?.update(dt);\n      police.setNightFactor(renderer.dayState.nightFactor);\n      police.update(dt);\n'
assert s.count(d)==1
rep='''      story?.update(dt);
      police.setStoryWorld(storyMissions?.isActive() ?? false);
      police.setNightFactor(renderer.dayState.nightFactor);
      police.update(dt);
'''
s=s.replace(d,rep,1)
open(p,'w').write(s)
print('ok')
