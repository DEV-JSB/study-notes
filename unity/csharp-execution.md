# C# 코드가 실행되기까지 — 컴파일은 두 번, JIT와 AOT

> Unity · C# 실행 · 2026-12-09 — 직접 눌러 보는 그림은 [csharp-execution.html](csharp-execution.html)
>
> 앞 노트: [Unity 오브젝트는 둘이다 — C# 세계와 C++ 세계](two-worlds.md). 이 노트는 원래 그 노트의 한 절이었는데, 복기하면서 따로 나눴다

## 발단

[두 세계 노트](two-worlds.md)를 쓴 다음 날, 노트를 덮고 복기했다. "에디터에서 Play를 누르면 `Update` 안의 코드가 실행되기까지 무슨 일이 일어나냐"는 질문에 이렇게 답했다.

> Play를 누르면 C#으로 작성된 코드들이 기계어 코드로 변환되어서, 에디터에서는 JIT 방식으로 컴파일되어 기계어로 변환되어 실행됩니다.

JIT가 언제, 얼마만큼 바꾸냐고 다시 묻자 이렇게 답했다.

> 실행을 할 때 JIT는 새로운 메서드 또는 수정된 메서드가 있을 때 부분적으로 바꿉니다.

복기가 끝나고 질문이 꼬리를 물었다. "컴파일을 실행 중에 한다고?", "`Init()`을 수정했으면 JIT로 바꿔 둔 기계어도 수정해야 하는 거 아님?", "코드를 조금만 수정해도 저장하면 모든 코드가 처음 올라오는 거임?"

게임 장면으로 옮기면 이렇다. 적 스크립트의 `Init()` 한 줄을 고치고 저장한 뒤 Play를 누른다. 고친 내용은 어디서, 언제 기계어가 되나? 예전에 만들어 둔 `Init` 기계어는 고쳐지나, 버려지나?

**한 줄 결론: C# 코드는 두 번 컴파일된다. 저장할 때 C# → IL(같은 DLL에 든 스크립트 전부), 실행할 때 IL → 기계어. 에디터의 JIT는 함수가 처음 실행될 때 그 함수만 바꾸고 저장해 둔다. 코드를 고쳐 저장하면 바꿔 둔 기계어는 고치는 게 아니라 전부 버리고, 다시 처음부터다.**

## 1. 컴파일은 두 번 — 저장할 때, 실행할 때

"컴파일"이라는 말이 두 번 나와서 헷갈렸다. 둘은 하는 일도, 일어나는 때도 다르다.

| | 언제 | 무엇을 무엇으로 | 누가 |
|---|---|---|---|
| 첫 번째 컴파일 | 스크립트를 **저장할 때** (Play 전) | C# → IL | 에디터 안의 C# 컴파일러 |
| 두 번째 컴파일 | **Play 중**, 그 함수가 처음 실행되려는 순간 | IL → 기계어 | JIT (Mono 런타임 안에 있음) |

보통 "컴파일"이라고 하면 첫 번째 컴파일(C# → IL)을 떠올린다. 저장하면 에디터 오른쪽 아래가 빙글 도는 그것이고, 문법 오류가 있으면 여기서 Console에 빨간 에러가 뜬다. 두 번째 컴파일(IL → 기계어)이 JIT다. 이름부터 Just-In-Time, "딱 그때 맞춰서"라는 뜻이다.

## 2. 첫 번째 컴파일 — C# → IL

C#은 기계어로 바로 가지 않고, 먼저 **IL**(Intermediate Language, 중간 언어)로 컴파일된다.

| | C++ | C# |
|---|---|---|
| 컴파일 결과 | 그 CPU 전용 기계어. Windows용과 ARM 폰용을 따로 컴파일 | IL. CPU를 아직 정하지 않은 기계어 바로 전 단계 |
| 기계어가 되는 때 | 컴파일할 때 | IL을 실행할 때(Mono) 또는 빌드할 때(IL2CPP) |

IL은 **DLL** 파일에 담긴다. 어느 스크립트가 어느 DLL에 들어가는지는 폴더 위치로 미리 정해져 있다 ([Unity 문서: Predefined assemblies reference](https://docs.unity.com/en-us/engine/6000.0/manual/programming-environment/script-compilation/assembly-definition-files/script-compile-order-folders)).

| 스크립트 위치 | 들어가는 DLL |
|---|---|
| 일반 폴더 (대부분의 게임 스크립트) | `Assembly-CSharp.dll` |
| `Editor`라는 이름의 폴더 안 | `Assembly-CSharp-Editor.dll` |
| `Plugins` 같은 특수 폴더 안 | `Assembly-CSharp-firstpass.dll` |
| 어셈블리 정의 파일(`.asmdef`)이 있는 폴더 안 | 그 asmdef 이름의 DLL (따로) |
| Package Manager로 받은 패키지 | 패키지마다 자기 DLL (따로) |

이 프로젝트(unity-study)를 2026-12-09에 직접 세어 봤다. `Assets` 안의 `.cs` 파일은 63개, asmdef 파일은 0개, `Library/ScriptAssemblies`의 DLL은 `Assembly-CSharp.dll`과 `Assembly-CSharp-Editor.dll` 두 개였다. 01장부터 09장까지 Editor 폴더 밖의 스크립트는 전부 `Assembly-CSharp.dll` 한 파일에 들어 있다.

## 3. 두 번째 컴파일 — IL → 기계어, JIT와 AOT

IL을 기계어로 바꾸는 방식은 두 가지이고, 이름이 짝을 이룬다. **JIT**(Just-In-Time)는 "딱 필요한 때", **AOT**(Ahead-Of-Time)는 "미리"라는 뜻이다. Mono가 JIT, IL2CPP가 AOT다 ([Unity 문서: Mono](https://docs.unity.com/en-us/engine/6000.0/manual/programming-environment/scripting-backends/mono), [Unity 문서: IL2CPP](https://docs.unity.com/en-us/engine/6000.0/manual/programming-environment/scripting-backends/il2cpp)).

| | JIT — Mono | AOT — IL2CPP |
|---|---|---|
| 언제 바꾸나 | 게임이 도는 중 | 빌드할 때 |
| 한 번에 얼마나 바꾸나 | 함수 하나씩. 그 함수가 처음 실행되려는 순간 | 프로그램 전체를 한꺼번에 |
| 거치는 길 | IL → 기계어 | IL → C++ 코드 → 플랫폼의 C++ 컴파일러 → 기계어 |
| 게임과 같이 배포되는 것 | IL(DLL) + Mono 런타임 (JIT 포함) | 기계어 + 작은 런타임 (JIT 없음) |
| 게임 중 변환 비용 | 함수가 처음 실행될 때마다 잠깐 있다 | 없다. 이미 다 기계어 |
| 저장 · 빌드할 때 기다리는 시간 | 짧다. 첫 번째 컴파일(C# → IL)만 하면 끝 | 길다. Unity 문서도 IL2CPP 빌드가 Mono보다 상당히 길 수 있다고 적는다 |
| JIT를 지원하지 않는 플랫폼 (iOS 등) | 쓸 수 없다 | 쓸 수 있다. 이런 플랫폼에서는 필수 |

- 첫 번째 컴파일(C# → IL)은 어느 방식이든 항상 전부 한다. JIT냐 AOT냐는 **두 번째 컴파일(IL → 기계어)을 언제 하느냐**의 차이다. 그래서 "저장할 때 전부 컴파일하니까 그게 AOT 아니냐"는 아니다. 저장할 때는 기계어가 한 줄도 만들어지지 않는다
- IL2CPP는 처음부터 iOS처럼 Mono와 JIT를 지원하지 않는 플랫폼을 위해 만들어졌다 ([Unity 문서: IL2CPP 소개](https://docs.unity.com/en-us/engine/6000.0/manual/programming-environment/scripting-backends/il2cpp/il2cpp-introduction). 빌드 시간 이야기도 이 문서에 있다)
- 에디터는 저장하고 Play를 누르는 일을 하루에 수백 번 반복한다. 그때마다 C++ 컴파일까지 기다리면 일을 못 하니, 기다림이 짧은 JIT가 맞는다 (커뮤니티 표준. Unity 문서가 이 이유를 직접 적지는 않는다)
- 두 방식 모두 런타임에 **GC는 있다.** 그래서 IL2CPP로 빌드해도 [두 세계 노트](two-worlds.md)의 C# 세계(GC가 치우는 곳)와 C++ 세계(`Destroy`로 지우는 곳) 구분은 그대로 남는다

## 4. JIT의 "처음 실행될 때" — 함수마다 한 번

"부른다"는 그 함수를 실행시킨다는 뜻이다 (호출, call). "처음 불릴 때"는 **Play 한 번 하는 동안, 그 함수가 처음으로 실행되려는 순간**이다.

```csharp
public class Enemy : MonoBehaviour
{
    void Start()  { ... }                       // 시작할 때 한 번
    void Update() { ... }                       // 매 프레임
    public void TakeDamage(int damage) { ... }  // 맞았을 때만
    public void Die() { ... }                   // 죽을 때만
}
```

Play를 누르면 JIT는 이 네 개를 미리 바꿔 두지 않는다. **실행 차례가 온 함수만** 그 순간에 바꾼다.

| 순간 | 실행되려는 함수 | JIT가 하는 일 |
|---|---|---|
| Play 누름 | 아직 없음 | 아무것도 안 바꿈. 네 개 다 IL 상태 |
| 게임 시작 | `Start` | 처음이다 → **`Start`만** 기계어로 바꾸고 실행 |
| 1프레임 | `Update` | 처음이다 → **`Update`만** 바꾸고 실행 |
| 2프레임 ~ 999프레임 | `Update` | 1프레임에 바꿔 둔 기계어를 그대로 실행 (바꾸지 않음) |
| 3초에 총알에 맞음 | `TakeDamage` | 처음이다 → **`TakeDamage`만** 바꾸고 실행 |
| 또 맞음 | `TakeDamage` | 그대로 실행 |
| 끝까지 안 죽음 | `Die`는 한 번도 실행 안 됨 | `Die`는 **끝까지 기계어로 안 바뀜** |

바꾼 기계어는 저장해 두고 다음 실행부터 그대로 쓴다 (.NET 런타임의 JIT 표준 동작. Unity 문서는 "Mono는 JIT로 C# 코드를 바꾼다"까지만 적는다). 그래서 `Update`가 1000번 실행돼도 기계어로 바꾸는 건 맨 처음 한 번뿐이다.

같은 적을 AOT로 빌드하면 이렇다.

| | `Start` · `Update` · `TakeDamage` | 한 번도 안 불린 `Die` |
|---|---|---|
| JIT (Mono, 에디터) | 각자 처음 실행되는 순간에 바꿈 | 안 바꿈 |
| AOT (IL2CPP) | 빌드할 때 이미 다 바꿔 둠 | 이것도 빌드할 때 이미 바꿔 둠 |

## 5. 코드를 고쳐 저장하면 — 기계어는 고치지 않고 전부 버린다

발단의 질문 "`Init()`을 수정했으면 기계어도 수정해야 하는 거 아님?"의 답이다. 기계어를 고치지 않는다. **통째로 버리고, 다시 "처음"부터 한다.**

| 순서 | 일어나는 일 | `Init`의 상태 |
|---|---|---|
| 1 | `Init`을 새로 쓰고 저장 → C# → IL 컴파일 | IL: 새 `Init` / 기계어: 없음 |
| 2 | Play, `Init`이 처음 실행되려 함 → JIT | 기계어: 버전 1 |
| 3 | Play를 끄고 `Init`을 수정해서 저장 → C# → IL **다시** 컴파일 | IL: 수정된 `Init` |
| 4 | 에디터가 예전 DLL을 내리고 새 DLL을 올림 (도메인 리로드, domain reload) | **예전 기계어는 같이 버려짐** → 기계어: 없음 |
| 5 | Play, `Init`이 실행되려 함 → 새로 올린 DLL에서는 이게 **처음**이다 → JIT | 기계어: 버전 2 (수정된 내용) |

- 수정이 반영되는 곳은 **IL**이다. 저장할 때 IL이 새로 만들어진다
- "처음"의 기준은 "그 함수가 생긴 뒤 처음"이 아니라 **"지금 올라와 있는 DLL에서 처음"**이다. 저장할 때마다 DLL이 새로 올라오니까 "처음"도 새로 시작된다
- 저장하면 다시 컴파일하고 스크립트를 다시 불러오는 건 엔진 표준이다. 그때 JIT 기계어도 같이 버려지는 건 Mono 런타임의 동작이다 (커뮤니티 표준. Unity 문서에 이 문장이 직접 있지는 않다)
- 기본 설정에서는 **Play에 들어갈 때도** 스크립트를 다시 불러온다 (엔진 표준. 설정으로 끌 수 있다). 그래서 코드를 안 고쳤어도 Play를 누를 때마다 JIT는 처음부터 다시 한다

직접 눌러 보는 그림은 [csharp-execution.html](csharp-execution.html)의 "고치기 · 저장은 C#과 IL 사이, Play부터 기계어"에 있다.

### 한 줄만 고쳐도 같은 DLL 전부

"DLL이 올라온다"(load)는 에디터가 그 파일을 메모리로 불러와 실행할 수 있게 만든다는 뜻이다. DLL 안에서 함수 하나만 골라 바꿔 끼우지 않고, **파일째 새로 만들고 통째로 다시 불러온다** (엔진 표준). 그래서 09의 `NullTestEnemy.cs`에서 한 줄만 고쳐도 이렇게 된다.

| 순서 | 일어나는 일 | 범위 |
|---|---|---|
| 1 | C# → IL 컴파일 | `NullTestEnemy.cs`만이 아니라 `Assembly-CSharp.dll`에 들어가는 스크립트 전부 (이 프로젝트라면 01~09장) |
| 2 | 예전 DLL을 내리고 새 DLL을 올림 | 스크립트 전부 |
| 3 | 예전에 JIT로 만든 기계어 | **전부 버려짐** → 전부 "기계어 없음" 상태 |
| 4 | 다음 Play | 그중 **그 판에서 실행되는 함수만**, 처음 실행될 때 다시 기계어로 |

4번에서 "싹 다 다시 번역"되지는 않는다. 09 실습 씬에서 Play하면 `UnityNullChecker`와 `NullTestEnemy`의 함수만 다시 번역되고, 그 씬에서 한 번도 실행되지 않는 01~08장 스크립트는 IL 상태 그대로 남는다.

프로젝트가 커질수록 저장할 때 기다리는 시간이 길어지는 이유가 1번이다. 고친 건 한 줄인데 기다리는 건 같은 DLL 전체의 컴파일이다. 그래서 큰 프로젝트는 **어셈블리 정의 파일(Assembly Definition, `.asmdef`)** 로 스크립트를 여러 DLL로 나눠, 고친 쪽 DLL(과 그걸 쓰는 DLL)만 다시 컴파일되게 한다 (공식 문서/엔진 표준). 개인 · 작은 프로젝트는 거의 나누지 않고, 스크립트가 많은 프로젝트일수록 나눈다 (커뮤니티 표준).

## 6. 런타임 — JIT는 기계에 들어 있지 않다

"그럼 어느 기계에나 JIT가 있나?"를 물어보니 답은 아니다였다. JIT는 CPU나 OS가 아니라 **런타임(runtime)** 의 일부다. 런타임은 우리 C# 코드가 돌아가도록 옆에서 같이 실행되는 프로그램이고, Unity에서는 Mono가 그 런타임이다. 에디터 안에도 들어 있고 Mono로 빌드한 게임에도 들어간다 ([Unity 문서: Mono](https://docs.unity.com/en-us/engine/6000.0/manual/programming-environment/scripting-backends/mono)).

| Mono 런타임이 하는 일 | 이 노트에서 본 것 |
|---|---|
| DLL(IL)을 읽어 들인다 | `Assembly-CSharp.dll`. 저장하면 새 DLL로 다시 읽는다 |
| JIT: 처음 실행되는 함수를 기계어로 바꾼다 | `Start`, 첫 `Update`, 첫 `TakeDamage` |
| GC: 관리 힙을 청소한다 | C# 껍데기를 치우는 쪽 ([두 세계 노트](two-worlds.md)) |

그래서 Mono로 빌드한 게임은 **런타임을 게임 폴더에 같이 넣어서** 배포한다. Windows 빌드라면 `MonoBleedingEdge` 폴더가 런타임이고, 우리 IL은 `게임이름_Data/Managed/Assembly-CSharp.dll`에 들어간다 (커뮤니티 표준).

## 7. 에디터는 설정과 상관없이 항상 Mono JIT

Edit → Project Settings → Player → Other Settings → Configuration의 **Scripting Backend** 설정은 **빌드한 게임에만** 적용된다. 에디터에서 Play 할 때는 이 설정을 IL2CPP로 바꿔도 Mono JIT로 돈다. Unity 문서는 "에디터가 Mono를 품고 있다"까지 적고 ([Unity 문서: Mono](https://docs.unity.com/en-us/engine/6000.0/manual/programming-environment/scripting-backends/mono)), "설정과 상관없다"는 문장은 문서에 직접 없다. 이 부분은 커뮤니티 표준이다.

| | 첫 번째 컴파일 (C# → IL) | 두 번째 컴파일 (IL → 기계어) | JIT | GC |
|---|---|---|---|---|
| 에디터 (Play 포함) | 스크립트를 저장할 때 | Mono JIT. 함수가 처음 실행될 때 한 번 | 있음 | 있음 |
| Mono로 빌드한 게임 | 빌드할 때 | Mono JIT. 게임 중 함수가 처음 실행될 때 한 번 | 있음 (게임 폴더에 런타임 동봉) | 있음 |
| IL2CPP로 빌드한 게임 | 빌드할 때 | 빌드할 때 IL → C++ → 기계어로 전부 | 없음 | 있음 |

그래서 IL2CPP 플랫폼으로 내는 게임은 에디터에서 멀쩡해도 빌드해서 따로 돌려 봐야 한다. 에디터에서 잘 되던 것이 IL2CPP로 빌드한 뒤에만 터지는 버그가 생길 수 있다.

## 정리

복기 뒤 꼬리 질문을 따라 내려온 다음, 스스로 이렇게 정리했다.

> C# 코드를 수정하고 저장하면 컴파일이 IL 코드로 변환함. 이때 코드를 조금만 수정해도 같은 DLL 파일에 있는 스크립트들은 다 "새로 불리는 메서드" 상태가 됨. 그러고 실행하면 JIT 방식으로 사실상 그럼 싹 다 기계어로 다시 번역되는 거 아님?

앞의 두 문장은 맞았다. "새로 불리는 메서드 상태"에 이름을 붙이면 **"아직 기계어가 없는 상태"** 다. 마지막 문장만 다듬으면 이렇다.

> 저장하면 같은 DLL의 함수가 **전부** 기계어 없는 상태로 돌아가고, 실행하면 그중 **실행되는 함수만** 처음 실행될 때 다시 기계어로 바뀐다.

1. C# 코드는 두 번 컴파일된다. 첫 번째 컴파일은 저장할 때 C# → IL, 두 번째 컴파일은 실행할 때 IL → 기계어
2. 첫 번째 컴파일(C# → IL)은 어느 방식이든 같은 DLL에 든 스크립트 전부를 한다. 기본은 게임 스크립트 전부가 `Assembly-CSharp.dll` 하나에 들어간다
3. 두 번째 컴파일(IL → 기계어)을 언제 하느냐가 JIT와 AOT의 차이다. JIT(Mono)는 게임 중에 함수 하나씩, 처음 실행되려는 순간 바꾸고 저장해 둔다. AOT(IL2CPP)는 빌드할 때 C++을 거쳐 전부 미리 바꾼다
4. 코드를 고쳐 저장하면 기계어는 고치지 않는다. DLL째 다시 올리면서 전부 버리고, 다음 실행 때 함수마다 다시 "처음"이다
5. JIT와 GC는 런타임(Mono)의 일이다. Mono 빌드는 런타임을 같이 넣어 가고, IL2CPP 빌드에는 JIT가 없다
6. 에디터는 Scripting Backend 설정과 상관없이 항상 Mono JIT로 돈다. 그래서 IL2CPP 빌드는 따로 돌려 봐야 한다

## 더 보기

- [Unity 오브젝트는 둘이다 — C# 세계와 C++ 세계](two-worlds.md) — 이렇게 실행 준비가 된 C# 코드가 플레이 중에 C++ 엔진과 서로 부르는 방식, 그리고 껍데기와 본체
- Unity 문서 (6000.0): [Scripting backends](https://docs.unity.com/en-us/engine/6000.0/manual/programming-environment/scripting-backends), [Mono](https://docs.unity.com/en-us/engine/6000.0/manual/programming-environment/scripting-backends/mono), [IL2CPP](https://docs.unity.com/en-us/engine/6000.0/manual/programming-environment/scripting-backends/il2cpp), [IL2CPP 소개](https://docs.unity.com/en-us/engine/6000.0/manual/programming-environment/scripting-backends/il2cpp/il2cpp-introduction), [Predefined assemblies reference](https://docs.unity.com/en-us/engine/6000.0/manual/programming-environment/script-compilation/assembly-definition-files/script-compile-order-folders)
