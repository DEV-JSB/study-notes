# Unity 오브젝트는 둘이다 — C# 세계와 C++ 세계, 그리고 C# 코드가 실행되기까지

> Unity · 엔진 구조 · 2026-12-08 — 직접 눌러 보는 그림은 [two-worlds.html](two-worlds.html)
>
> 실습 원본: [unity-study / 09.UnityNull](https://github.com/DEV-JSB/unity-study/tree/main/Assets/Chapter/09.UnityNull)

## 발단

나만의 C# 컨벤션 중에 "Unity 오브젝트에는 `?.`를 쓰지 않는다"가 있다. 이유를 물으면 "Unity의 null은 null이 아니라서"까지만 말할 수 있었다. 오늘 그 이유를 빈손으로 꺼내 보니 이렇게 설명했다.

> Destroy를 하면 완전히 Destroy가 된 게 아니다. 사라지려면 GC Collect가 되어야 하기 때문에, MonoBehaviour를 상속받은 오브젝트는 null 체크를 안심해서는 안 된다.

게임 장면으로 옮기면 이렇다. 적이 죽어서 `Destroy(enemy.gameObject)`를 불렀다. 다음 프레임에 다른 스크립트가 `enemy?.TakeDamage(10)`을 부른다. `?.`가 걸러 줄 거라 믿었지만 `TakeDamage`는 불렸고, 죽은 적의 체력이 깎였고, `transform`을 만지는 줄에서 `MissingReferenceException`이 났다.

왜 그런지 파 내려가 보니 null 이야기보다 아래에 **Unity가 두 언어, 두 세계로 나뉘어 돈다**는 구조가 있었다. 그리고 설명하다 보니 "C# 코드는 어떻게 실행되나"(IL, JIT, Mono, IL2CPP)도 흐릿했다. 이 노트는 그 바닥을 정리한다. `?.`와 `==`가 왜 다르게 답하는지는 이 구조 위에서 Unity null 노트로 이어진다.

**한 줄 결론: Unity 오브젝트 하나는 C# 세계의 껍데기와 C++ 세계의 본체, 두 개로 나뉘어 있다. 껍데기는 런타임의 GC가, 본체는 엔진의 `Destroy`가 따로 치운다. 그래서 한쪽만 남는 상태가 생긴다.**

## 1. 두 세계 — 엔진은 C++, 스크립트는 C#

Unity 엔진 자체는 C++로 만들어져 있고, 우리는 C#으로 스크립트를 짠다 (공식 문서). 둘은 사는 곳도, 치우는 사람도 다르다.

| | C# 세계 (managed) | C++ 세계 (native) |
|---|---|---|
| 무엇이 사나 | 우리 스크립트. `NullTestEnemy`의 `_hp` 같은 필드 | 엔진. Transform, 렌더러, 물리, 콜라이더 |
| 메모리 | 관리 힙 (managed heap) | 네이티브 메모리 |
| 누가 치우나 | 런타임의 GC. 아무 변수도 가리키지 않을 때만 | 엔진. `Destroy`를 부르거나 씬을 내릴 때 |

"managed(관리되는)"라는 이름은 **런타임이 메모리를 관리해 주는 세계**라는 뜻이다. 런타임이 뭔지는 2절에서 본다.

## 2. C# 코드는 어떻게 실행되나 — IL, 그리고 Mono와 IL2CPP

처음 설명에서 "JIT 같은 걸로 연결되어서 Update가 돌아간다"고 했다. 단계를 하나씩 나눠 보니 JIT는 "C# 코드를 실행하는 방법"이었고, 두 세계를 잇는 것과는 다른 이야기였다 (연결은 3절).

### C# → IL

C#은 기계어로 바로 가지 않고, 먼저 **IL**(Intermediate Language, 중간 언어)로 컴파일된다. 스크립트를 저장하면 에디터가 컴파일해서 `Library/ScriptAssemblies/Assembly-CSharp.dll`에 담는다 (공식 문서).

| | C++ | C# |
|---|---|---|
| 컴파일 결과 | 그 CPU 전용 기계어. Windows용과 ARM 폰용을 따로 컴파일 | IL. CPU를 아직 정하지 않은 기계어 바로 전 단계 |
| 기계어가 되는 때 | 컴파일할 때 | IL을 실행할 때(Mono) 또는 빌드할 때(IL2CPP) |

`NullTestEnemy.TakeDamage`의 `_hp -= damage;` 한 줄은 IL로 대략 이렇게 바뀐다 (Release 빌드 기준).

```
ldarg.0                              // this 를 쌓는다
ldarg.0                              // this 를 한 번 더 쌓는다
ldfld   int32 NullTestEnemy::_hp     // this._hp 값을 꺼낸다
ldarg.1                              // damage 를 쌓는다
sub                                  // 뺀다
stfld   int32 NullTestEnemy::_hp     // 결과를 this._hp 에 넣는다
```

C# 한 줄이 "꺼내고, 빼고, 넣는" 작은 단계로 쪼개진다. [경쟁 상태 노트](race-condition.md)의 "`_count++` 한 줄은 세 단계다"와 같은 모양이다.

### IL → 기계어 (Mono): 메서드가 처음 불리는 순간 그 메서드만

Mono는 **JIT**(Just-In-Time) 방식이다. 프로그램 전체를 한 번에 바꾸지 않고, **메서드가 처음 불리는 순간 그 메서드 하나만** 기계어로 바꾼 뒤, 바꾼 결과를 저장해 두고 다음부터는 그대로 쓴다 (공식 문서). 에디터에서 Play를 한 번 하면 이런 순서다.

| 순서 | 일어나는 일 | 기계어 변환 |
|---|---|---|
| 1 | 스크립트를 저장한다 | C# → IL 컴파일만. 기계어는 아직 없다 |
| 2 | Play를 누른다 | 아직 없다 |
| 3 | 엔진이 `Start`를 처음 부른다 | 이 순간 `Start` 하나만 기계어로 바꾸고 실행 |
| 4 | 첫 프레임에 `Update`를 부른다 | 이 순간 `Update` 하나만 바꾸고 실행 |
| 5 | 두 번째 프레임부터의 `Update` | 변환 없음. 4번에서 바꿔 둔 것을 그대로 실행 |
| 6 | 적이 처음 맞아서 `TakeDamage`가 처음 불린다 | 이 순간 `TakeDamage` 하나만 바꾸고 실행 |
| 7 | 끝까지 한 번도 안 불린 메서드 | 끝까지 안 바꾼다 |

스크립트를 고쳐 다시 컴파일하면 저장해 둔 기계어도 버려지고 처음부터 다시 바꾼다.

### 런타임 — JIT는 기계에 들어 있지 않다

"그럼 어느 기계에나 JIT가 있나?"를 물어보니 답은 아니다였다. JIT는 CPU나 OS가 아니라 **런타임(runtime)** 의 일부다. 런타임은 우리 C# 코드가 돌아가도록 옆에서 같이 실행되는 프로그램이고, Unity에서는 Mono가 그 런타임이다 (공식 문서).

| Mono 런타임이 하는 일 | 이 노트에서 본 것 |
|---|---|
| DLL(IL)을 읽어 들인다 | `Assembly-CSharp.dll` |
| JIT: 처음 불리는 메서드를 기계어로 바꾼다 | `Start`, 첫 `Update`, 첫 `TakeDamage` |
| GC: 관리 힙을 청소한다 | 1절 표의 "누가 치우나"에서 C# 세계 칸 |

그래서 Mono로 빌드한 게임은 **런타임을 게임 폴더에 같이 넣어서** 배포한다. Windows 빌드라면 `MonoBleedingEdge` 폴더가 런타임이고, 우리 IL은 `게임이름_Data/Managed/Assembly-CSharp.dll`에 들어간다 (Mono로 빌드한 Windows 게임 폴더 구성).

### IL → 기계어 (IL2CPP): 빌드할 때 전부 미리

IL2CPP는 **빌드할 때** IL을 C++ 코드로 바꾸고, 그 C++을 플랫폼의 C++ 컴파일러로 기계어까지 만든다 (공식 문서). 게임이 도는 중에는 변환 단계가 없다.

- IL2CPP 빌드에도 작은 런타임이 같이 들어간다. **JIT는 없고 GC는 있다.** 그래서 IL2CPP로 빌드해도 C# 세계(GC가 치우는 곳)와 C++ 세계(`Destroy`로 지우는 곳)의 구분은 그대로 남는다. 처음에 "Mono의 세계"라고 불렀는데, Mono가 아예 없는 IL2CPP 빌드에서도 남는 구분이라 "C# 세계"가 맞는 이름이다
- iOS는 앱이 실행 중에 기계어를 새로 만들어 실행하는 것을 금지한다. JIT가 하는 일이 바로 그것이라 iOS는 IL2CPP로만 빌드된다 (공식 문서)

### 에디터는 설정과 상관없이 항상 Mono JIT

Project Settings → Player → Other Settings → **Scripting Backend** 설정은 **빌드한 게임에만** 적용된다. 에디터에서 Play 할 때는 이 설정을 IL2CPP로 바꿔도 Mono JIT로 돈다 (공식 문서).

| | ① C# → IL | ② IL → 기계어 | JIT | GC |
|---|---|---|---|---|
| 에디터 (Play 포함) | 스크립트를 저장할 때 | Mono JIT. 메서드가 처음 불릴 때 한 번 | 있음 | 있음 |
| Mono로 빌드한 게임 | 빌드할 때 | Mono JIT. 게임 중 메서드가 처음 불릴 때 한 번 | 있음 (게임 폴더에 런타임 동봉) | 있음 |
| IL2CPP로 빌드한 게임 | 빌드할 때 | 빌드할 때 IL → C++ → 기계어로 전부 | 없음 | 있음 |

그래서 IL2CPP 플랫폼으로 내는 게임은 에디터에서 멀쩡해도 빌드해서 따로 돌려 봐야 한다. 에디터에서는 IL2CPP로 돌려 볼 방법이 없다.

## 3. 두 세계는 서로를 어떻게 부르나 — 양쪽 방향

JIT는 C# 코드를 "돌 수 있게" 만들 뿐이다. 두 세계가 서로를 부르는 다리는 따로 있고, 방향이 둘이다 (공식 문서).

| 방향 | 예 | 무슨 일이 일어나나 |
|---|---|---|
| C# → C++ | `transform.position`을 읽는다 | C# 쪽 속성은 C++ 엔진 함수로 넘어가게 선언돼 있다. 값은 C++ 세계의 Transform에 있다 |
| C++ → C# | 매 프레임 `Update`가 불린다 | 엔진이 자기 프레임 순서에 맞춰 C# 세계의 `Update`를 부른다 |

C# → C++ 방향은 Unity가 공개한 C# 쪽 소스 [UnityCsReference](https://github.com/Unity-Technologies/UnityCsReference)에서 볼 수 있다. `Transform`의 `position` 같은 속성은 본문이 C#에 없고, C++ 엔진 함수와 이어지도록 선언만 돼 있다.

## 4. Unity 오브젝트 하나 = 껍데기 + 본체

`GameObject`, `MonoBehaviour`처럼 `UnityEngine.Object`를 상속하는 것은 **두 세계에 하나씩, 둘로** 존재한다.

| | C# 껍데기 | C++ 본체 |
|---|---|---|
| 사는 곳 | 관리 힙 | 네이티브 메모리 |
| 들고 있는 것 | 우리 필드(`_hp`) + **본체의 주소(`m_CachedPtr`)** | Transform, 렌더러 같은 엔진 데이터 |
| 우리 변수 `enemy`가 가리키는 것 | 이것 | 직접 가리키지 않는다. 껍데기가 들고 있는 주소로 찾아간다 |

`m_CachedPtr`는 `UnityEngine.Object`의 필드로, UnityCsReference에서 볼 수 있다. `transform`처럼 본체가 필요한 기능은 이 주소를 따라 C++ 세계로 간다.

### 누가 만드나 — 엔진에게 부탁해야 본체가 생긴다

| 만드는 코드 | C# 껍데기 | C++ 본체 | 이유 |
|---|---|---|---|
| `new GameObject("Enemy")` | 생김 | 생김 | `GameObject`의 생성자가 안에서 엔진에게 "본체 하나 만들어 줘"라고 부탁한다 |
| `enemyObject.AddComponent<NullTestEnemy>()` | 생김 | 생김 | `AddComponent`가 엔진에게 부탁한다 |
| `new NullTestEnemy()` | 생김 | **안 생김** | `new`는 순수 C# 문법이라 엔진이 모른다 |

`new GameObject()`도 `new`인데 본체가 생기는 걸 보면, 차이는 `new`가 아니라 **생성자 안에서 엔진에게 부탁하느냐**다. MonoBehaviour를 `new`로 만들면 Unity는 Console에 "MonoBehaviour는 `new`로 만들 수 없고 `AddComponent()`로만 붙일 수 있다"는 경고를 띄운다 (엔진 경고 메시지). 이렇게 만든 객체는 처음부터 껍데기만 있다.

## 5. 누가 치우나 — 따로 치우니까 한쪽만 남는다

1절 표대로 껍데기는 GC가, 본체는 `Destroy`가 치운다. 치우는 쪽이 다르니 **한쪽만 남는 상태**가 생긴다.

| 상태 | C# 껍데기 | C++ 본체 | 어떻게 생기나 |
|---|---|---|---|
| 정상 | 있음 | 있음 | `AddComponent`로 만든 직후 |
| Destroy 뒤 | **있음** | 지워짐 | `Destroy`는 본체만 지운다. 껍데기는 `enemy` 변수가 붙잡고 있다 |
| 처음부터 | 있음 | **없음** | `new NullTestEnemy()` |
| 둘 다 없음 | 없음 | 지워짐 | `Destroy` 뒤에 `enemy = null`로 놓아주고, GC가 돈 뒤 |

09 실습에서 Destroy 뒤 상태를 값으로 찍어 봤다. 적을 만들고, `Destroy(enemy.gameObject)`를 부르고, 같은 프레임과 다음 프레임에 `enemy?.TakeDamage(10)`을 불렀다. `TakeDamage`는 아래 세 줄이다.

```csharp
_hp -= damage;                                    // 껍데기의 필드
Debug.Log($"[NullTestEnemy] 남은 체력 {_hp}");      // 껍데기의 필드
transform.position += Vector3.up * 0.1f;          // 본체에게 물어봐야 하는 값
```

| 시점 | C# 껍데기 | C++ 본체 | `_hp` 줄 | `transform` 줄 |
|---|---|---|---|---|
| Destroy 바로 뒤 (같은 프레임) | 있음 | 아직 있음 | 성공 | 성공 |
| 다음 프레임 | 있음 | 지워짐 | **성공** (체력 60 → 50) | `MissingReferenceException` |

- 같은 프레임에는 본체가 아직 살아 있었다. `Destroy`는 본체를 그 프레임 끝에 지운다 (공식 문서)
- 다음 프레임에는 껍데기만 남았다. 껍데기의 필드를 만지는 `_hp` 줄은 **에러 없이 성공했고**, 본체로 가야 하는 `transform` 줄만 예외가 났다. 실습 전에 세운 가설("`_hp` 줄은 괜찮고 `transform` 줄은 터진다")과 같았다
- 에러 없이 성공한 쪽이 더 위험하다. 죽은 적의 체력이 깎이고, 사망 처리가 한 번 더 돌면 보상이 두 번 나갈 수 있다

발단의 처음 설명 "사라지려면 GC Collect가 되어야 한다"는 반만 맞았다. GC는 **아무 변수도 가리키지 않는** 껍데기만 치운다. `enemy` 필드가 껍데기를 붙잡고 있으면 GC가 몇 번 돌아도 껍데기는 남는다.

이 "껍데기만 남은" 상태를 Unity가 `==`로 어떻게 다루는지, 그리고 `?.`가 왜 그걸 못 거르는지는 Unity null 노트에서 다룬다.

## 정리 — 면접에서 이렇게 답한다

처음 설명은 이랬다.

> 유니티는 기본적으로 C++ 코드로 만들어진 엔진이고, 사용자가 C#으로 스크립트를 짜는 방식이다. 이 둘이 유기적으로 어떻게 동작하냐면, 컴파일하고 실행 단계에서 JIT(필요할 때마다 부분적으로만 제때제때 기계어로 변환)를 통해 로직이 서로 돌아갈 수 있게 한다. 그렇기 때문에 사실상 본체는 C++ 쪽에 있다고 보면 되고, 그걸 인지하는 게 중요하다.

맞은 곳은 엔진과 스크립트의 언어, JIT의 정의, 본체가 C++ 쪽에 있다는 것이었다. 빈 곳은 두 군데였다. JIT(실행)와 두 세계의 호출 다리(연결)를 섞었고, "인지하는 게 중요하다"에서 멈춰 **무엇이 생기는지**를 말하지 못했다. 채워서 다시 쓰면 이렇다.

> Unity는 C++로 만든 엔진이고, 사용자는 C#으로 스크립트를 짭니다. C# 스크립트는 IL로 컴파일되고, 에디터와 Mono 빌드에서는 JIT가 메서드가 처음 불릴 때 기계어로 바꿉니다. IL2CPP 빌드에서는 빌드할 때 C++을 거쳐 미리 바꾸고요. 두 세계는 양방향으로 서로를 부릅니다. 엔진은 매 프레임 C#의 Update를 부르고, C#은 transform.position 같은 API로 엔진 기능을 부릅니다. 그리고 GameObject나 MonoBehaviour 같은 Unity 오브젝트는 C# 껍데기와 C++ 본체 두 개로 나뉘어 있고, 껍데기는 GC가, 본체는 Destroy가 치웁니다. 그래서 Destroy 뒤에도 껍데기만 남는 상태가 생깁니다.

1. Unity 엔진은 C++, 스크립트는 C#. 두 세계는 메모리도 치우는 쪽도 다르다
2. C#은 IL로 컴파일된다. Mono는 메서드가 처음 불릴 때 JIT로, IL2CPP는 빌드할 때 C++을 거쳐 기계어가 된다
3. JIT와 GC는 런타임의 일이다. Mono 빌드는 런타임을 같이 넣어 가고, IL2CPP 빌드에는 JIT가 없다
4. 에디터는 Scripting Backend 설정과 상관없이 항상 Mono JIT로 돈다
5. 두 세계는 양쪽으로 서로를 부른다. C# → C++ (`transform.position`), C++ → C# (`Update`)
6. Unity 오브젝트 하나 = C# 껍데기 + C++ 본체. 본체는 엔진에게 부탁해야 생긴다
7. 껍데기는 GC, 본체는 `Destroy`가 따로 치운다. 그래서 껍데기만 남는 상태가 생긴다

## 더 보기

- [같은 변수를 두 스레드가 더하면 값이 사라진다](race-condition.md) — C# 한 줄이 여러 단계로 쪼개지는 다른 예 (`_count++`)
- [UnityCsReference](https://github.com/Unity-Technologies/UnityCsReference) — Unity가 공개한 C# 쪽 소스. `UnityEngine.Object`의 `m_CachedPtr`, `Transform`의 엔진 함수 선언
- Unity 매뉴얼 — Scripting backends, Mono overview, IL2CPP overview 문서
